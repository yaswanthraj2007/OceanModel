import * as THREE from "three";

// Builds the land and seabed from `data.seabed`, which the backend averages from
// the full-resolution grid. The files hold no land heights, so land is drawn flat.

const LAND_HEIGHT = 0.07;    // flat land, just high enough to show its edge
const BEACH_SLOPE = 0.12;   // height change per unit of land share around the waterline
const SEABED_PASSES = 8;    // light smoothing of the seabed depth
const COAST_RANGE = 1.5;    // the coast map stores distances up to this many scene units

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// colour stops: [height or depth fraction, colour]
const LAND_STOPS = [[0, "#dcc48e"], [0.3, "#cdb67c"], [0.75, "#7f9a52"], [1, "#5f8049"]];
const SEABED_STOPS = [[0, "#d8c28f"], [0.12, "#b09a72"], [0.4, "#77705f"], [0.7, "#41444a"], [1, "#1b1e25"]];
const toStops = (list) => list.map(([t, c]) => [t, new THREE.Color(c)]);
const LAND = toStops(LAND_STOPS), SEABED = toStops(SEABED_STOPS);
const BASALT = new THREE.Color("#23262d");

function ramp(stops, t, out) {
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1], [t1, c1] = stops[i];
      return out.lerpColors(c0, c1, Math.max(0, (t - t0) / (t1 - t0)));
    }
  }
  return out.copy(stops[stops.length - 1][1]);
}

// Smooth value noise in 0..1.
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(0, 1, x - ix), fy = smooth(0, 1, y - iy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.15;

// One light 3x3 smoothing pass.
function blur(src, nx, ny) {
  const out = new Float32Array(src.length);
  for (let y = 0; y < ny; y++) {
    for (let x = 0; x < nx; x++) {
      let sum = 0, weight = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const px = x + dx, py = y + dy;
          if (px < 0 || py < 0 || px >= nx || py >= ny) continue;
          const w = (2 - Math.abs(dx)) * (2 - Math.abs(dy));
          sum += src[py * nx + px] * w; weight += w;
        }
      }
      out[y * nx + x] = sum / weight;
    }
  }
  return out;
}

// Distance from every cell to the nearest cell where `isTarget` is true, in scene units.
function distanceTo(isTarget, nx, ny, sx, sy) {
  const d = new Float32Array(nx * ny), diag = Math.hypot(sx, sy);
  for (let k = 0; k < d.length; k++) d[k] = isTarget(k) ? 0 : 1e6;
  const relax = (k, x, y, dir) => {
    const px = x - dir, py = y - dir;
    const inX = px >= 0 && px < nx, inY = py >= 0 && py < ny, ox = x + dir;
    if (inX) d[k] = Math.min(d[k], d[k - dir] + sx);
    if (inY) d[k] = Math.min(d[k], d[k - dir * nx] + sy);
    if (inX && inY) d[k] = Math.min(d[k], d[k - dir * nx - dir] + diag);
    if (inY && ox >= 0 && ox < nx) d[k] = Math.min(d[k], d[k - dir * nx + dir] + diag);
  };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) relax(y * nx + x, x, y, 1);
  for (let y = ny - 1; y >= 0; y--) for (let x = nx - 1; x >= 0; x--) relax(y * nx + x, x, y, -1);
  return d;
}

export function buildTerrain({ seabed, W, H, yOf, maxDepth, baseY }) {
  const { nx, ny } = seabed;
  const n = nx * ny;
  const land = blur(blur(seabed.land, nx, ny), nx, ny);
  let depth = seabed.depth;
  for (let i = 0; i < SEABED_PASSES; i++) depth = blur(depth, nx, ny);
  const xAt = (ix) => (ix / (nx - 1) - 0.5) * W;
  const zAt = (iy) => (0.5 - iy / (ny - 1)) * H;
  const sx = W / (nx - 1), sy = H / (ny - 1);
  const toLand = distanceTo((k) => land[k] >= 0.5, nx, ny, sx, sy);

  let shore = toLand;         // smoothed distance to the coast
  for (let i = 0; i < 3; i++) shore = blur(shore, nx, ny);

  // Height crosses 0 exactly where land = 0.5, with the same gentle slope on both sides.
  // The coast is then a smooth contour between grid points instead of a stair-step
  // along them; cliffs only start a little way from the waterline.
  const height = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const inland = land[k] - 0.5;
    height[k] = inland * BEACH_SLOPE;
    if (inland < 0) {
      height[k] += yOf(depth[k]) * smooth(0.12, 0.48, -inland) * smooth(0, 0.2, shore[k]);
      height[k] = Math.max(height[k], yOf(maxDepth));
    } else {
      height[k] += (LAND_HEIGHT - 0.5 * BEACH_SLOPE) * smooth(0.12, 0.48, inland);
    }
  }

  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) pos.set([xAt(k % nx), height[k], zAt((k / nx) | 0)], k * 3);
  const idx = [];
  for (let iy = 0; iy < ny - 1; iy++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      const a = iy * nx + ix, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();

  const normal = geometry.attributes.normal, c = new THREE.Color();
  for (let k = 0; k < n; k++) {
    const mottled = fbm(pos[k * 3] * 3 + 9, pos[k * 3 + 2] * 3 + 9) - 0.5;
    if (height[k] > 0) {
      ramp(LAND, Math.max(0, height[k] / LAND_HEIGHT), c);
    } else {
      ramp(SEABED, Math.min(1, Math.max(0, Math.pow(depth[k] / maxDepth, 0.7) + mottled * 0.16)), c);
      // sediment does not settle on steep slopes, so bare basalt shows there
      c.lerp(BASALT, 0.55 * smooth(0.35, 0.85, 1 - Math.abs(normal.getY(k))));
    }
    c.toArray(col, k * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(col, 3));

  // the four outer edges, each walked so that its faces point outwards
  const run = (len, f) => Array.from({ length: len }, (_, i) => f(i));
  const sides = [
    run(nx, (i) => i),                                // south
    run(ny, (i) => i * nx + nx - 1),                  // east
    run(nx, (i) => (ny - 1) * nx + nx - 1 - i),       // north
    run(ny, (i) => (ny - 1 - i) * nx),                // west
  ];

  // a vertical strip along each side; `top` and `bottom` give its edges
  const strip = (top, bottom) => {
    const p = [], along = [], floor = [], index = [];
    let offset = 0;
    for (const side of sides) {
      const base = p.length / 3;
      side.forEach((k, i) => {
        const x = pos[k * 3], z = pos[k * 3 + 2];
        if (i) offset += Math.hypot(x - pos[side[i - 1] * 3], z - pos[side[i - 1] * 3 + 2]);
        p.push(x, top(k), z, x, bottom(k), z);
        along.push(offset, offset);
        floor.push(height[k], height[k]);
        if (i) { const t = base + i * 2; index.push(t - 2, t - 1, t, t, t - 1, t + 1); }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("along", new THREE.Float32BufferAttribute(along, 1));
    g.setAttribute("ground", new THREE.Float32BufferAttribute(floor, 1));
    g.setIndex(index);
    return g;
  };

  // thin line around the block at height y, only where there is water at that height
  const contour = (y) => {
    const p = [], out = 1.001;
    for (const side of sides) {
      for (let i = 1; i < side.length; i++) {
        const a = side[i - 1], b = side[i];
        if (height[a] > y || height[b] > y) continue;
        p.push(pos[a * 3] * out, y, pos[a * 3 + 2] * out, pos[b * 3] * out, y, pos[b * 3 + 2] * out);
      }
    }
    return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  };

  // coast map for the water shader: R = distance to land, G = water depth
  const px = new Uint8Array(n * 4);
  for (let k = 0; k < n; k++) {
    px[k * 4] = 255 * Math.min(1, shore[k] / COAST_RANGE);
    px[k * 4 + 1] = 255 * Math.min(1, Math.max(0, height[k] / yOf(maxDepth)));
    px[k * 4 + 3] = 255;
  }
  const coastMap = new THREE.DataTexture(px, nx, ny, THREE.RGBAFormat);
  coastMap.magFilter = coastMap.minFilter = THREE.LinearFilter;
  coastMap.needsUpdate = true;

  return {
    geometry,
    rockWalls: strip((k) => height[k], () => baseY),
    waterWalls: strip(() => 0, (k) => Math.min(0, height[k])),
    contour,
    coastMap,
    coastRange: COAST_RANGE,
    // Water point nearest to (x, z) with at least `clearance` of open water around it.
    // Without such a point, the one farthest from land; null when there is no water.
    openWater(x, z, clearance) {
      let best = null, bestScore = Infinity;
      for (let k = 0; k < n; k++) {
        if (height[k] >= 0) continue;
        const px = pos[k * 3], pz = pos[k * 3 + 2];
        const room = Math.min(toLand[k], W / 2 - Math.abs(px), H / 2 - Math.abs(pz));
        const score = room >= clearance ? Math.hypot(px - x, pz - z) : 1e3 - room;
        if (score < bestScore) { bestScore = score; best = { x: px, z: pz }; }
      }
      return best;
    },
  };
}
