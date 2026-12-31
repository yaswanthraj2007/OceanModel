import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { colorAt, layerValues, rangeOf } from "@/lib/colormaps";
import { BANDS, bandOf, hasVariable } from "@/lib/layers";
import { buildTerrain } from "@/lib/terrain";
import { bodyMaterial, loadGround, makeWaveNormals, rockMaterial, surfaceMaterial, terrainMaterial } from "@/lib/oceanMaterials";

const W = 10;           // block width (west-east)
const SPAN = 3.8;       // block height (surface to deepest layer)
const BASE_Y = -SPAN - 0.35;   // underside of the rock
const POW = 0.5;        // squashes depth so the upper ocean stays readable
const N = 2200;         // current streaks
const FLOW_SPEED = 0.4; // grid cells per frame per m/s
const TAIL = 3.5;        // streak length in grid cells per m/s

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// A text label that always faces the camera.
function makeLabel(text, { color = "#cfeaf5", bg = null, scale = 1 } = {}) {
  const size = 56, font = `600 ${size}px system-ui, sans-serif`;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + (bg ? 64 : 24), h = size * 1.6;
  c.width = w; c.height = h;
  ctx.font = font;
  if (bg) {
    roundRect(ctx, 2, 2, w - 4, h - 4, h / 2.2);
    ctx.fillStyle = bg; ctx.fill();
    ctx.strokeStyle = "rgba(125,211,252,.9)"; ctx.lineWidth = 3; ctx.stroke();
  }
  ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  const k = 0.0042 * scale;
  sp.scale.set(w * k, h * k, 1);
  sp.renderOrder = 10;
  return sp;
}

const mkLine = (pts, color, opacity = 1) =>
  new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p))),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity })
  );

function disposeTree(root) {
  root.traverse((o) => {
    if (o.isInstancedMesh || o.isLight) o.dispose();    // instance buffers and shadow maps
    o.geometry?.dispose();
    const m = o.material;
    (Array.isArray(m) ? m : [m]).forEach((x) => { if (x) { x.map?.dispose(); x.dispose(); } });
  });
}

export function createOceanScene(container, data, opts = {}) {
  const { nx, ny, depths, lats, lons } = data;
  const nz = depths.length;
  const maxDepth = depths[nz - 1];
  const H = (W * ny) / nx;
  const state = {
    variable: opts.variable ?? "thetao",
    layer: opts.layer ?? 0,
    flow: (opts.variable ?? "thetao") === "speed",
    point: opts.point ?? null,
  };
  const yOf = (d) => -Math.pow(Math.max(d, 0) / maxDepth, POW) * SPAN;
  const xOf = (ix) => (ix / (nx - 1) - 0.5) * W;
  const zOf = (iy) => (0.5 - iy / (ny - 1)) * H;   // north points away from the camera
  // position <-> grid index, for evenly spaced latitudes and longitudes
  const indexOf = (list, v) => Math.min(1, Math.max(0, (v - list[0]) / (list[list.length - 1] - list[0]))) * (list.length - 1);
  const valueAt = (list, i) => list[0] + (Math.min(list.length - 1, Math.max(0, i)) / (list.length - 1)) * (list[list.length - 1] - list[0]);

  // ---------- scene, camera, controls ----------
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.1, 300);
  const HOME = new THREE.Vector3(9.1, 6.0, 11.0);
  const TARGET = new THREE.Vector3(0, -SPAN * 0.55, 0);
  // Narrow screens need more distance to fit the whole block.
  const goHome = () => {
    const fit = Math.max(1, 1.25 / camera.aspect);
    camera.position.copy(HOME).sub(TARGET).multiplyScalar(fit).add(TARGET);
  };
  goHome();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.appendChild(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.copy(TARGET);
  controls.domElement.style.touchAction = "pan-y";    // swiping up or down still scrolls the page
  controls.maxPolarAngle = Math.PI * 0.56;   // do not look from underneath
  controls.minDistance = 5;
  controls.maxDistance = 45;
  scene.add(new THREE.HemisphereLight(0xdcefff, 0x5a5240, 1.25));
  const sun = new THREE.DirectionalLight(0xffecc8, 3.1);
  sun.position.set(-10, 8.5, 4);    // low and from the side, so that mountains and trees cast shadows
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.015;
  const reach = Math.hypot(W, H) / 2 + 1;     // the whole block, whatever its shape
  sun.position.setLength(reach + 8);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 2 * reach + 16 });
  scene.add(sun);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;    // nothing that casts a shadow moves
  renderer.shadowMap.needsUpdate = true;
  // The glint on the water needs a light opposite the camera, behind the block.
  const glint = new THREE.Vector3(-9, 7, -8);
  const uTime = { value: 0 };

  // ---------- 1. land, seabed and the cut-away rock below ----------
  const terrain = buildTerrain({ seabed: data.seabed, W, H, yOf, maxDepth, baseY: BASE_Y,
    // the drawn grid is thinned, so it can end a little before the file does
    bounds: { south: lats[0], north: lats[ny - 1], west: lons[0], east: lons[nx - 1] },
  });
  const groundMaps = loadGround(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const ground = new THREE.Mesh(terrain.geometry, terrainMaterial({ uTime, span: SPAN, ground: groundMaps }));
  ground.castShadow = ground.receiveShadow = true;
  const rock = new THREE.Mesh(terrain.rockWalls, rockMaterial({ baseY: BASE_Y }));
  scene.add(ground, rock);

  // Forest: two trees modelled in Blender, repeated over the green land.
  // Without the model file the land simply stays without trees.
  let disposed = false;
  new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/trees.glb`).then((file) => {
    if (disposed) return;
    const at = new THREE.Object3D(), tint = new THREE.Color();
    for (const [name, conifer, scale, dark, light] of [
      ["Broadleaf", false, 0.034, "#2f5a1c", "#6f9a3a"], ["Conifer", true, 0.038, "#1d4424", "#3f6d38"],
    ]) {
      const spots = terrain.trees.filter((t) => t.conifer === conifer);
      const geometry = file.scene.getObjectByName(name).geometry, p = geometry.attributes.position;
      const shade = new Float32Array(p.count * 3);     // darker towards the ground
      for (let i = 0; i < p.count; i++) shade.fill(0.45 + 0.6 * Math.min(1, Math.max(0, p.getY(i))), i * 3, i * 3 + 3);
      geometry.setAttribute("color", new THREE.BufferAttribute(shade, 3));
      const forest = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }), spots.length);
      spots.forEach((t, i) => {
        at.position.set(t.x, t.y, t.z);
        at.rotation.y = t.tint * 6.28;
        at.scale.setScalar(scale * t.size);
        at.updateMatrix();
        forest.setMatrixAt(i, at.matrix);
        forest.setColorAt(i, tint.set(dark).lerp(new THREE.Color(light), t.tint));
      });
      forest.castShadow = forest.receiveShadow = true;
      scene.add(forest);
    }
    renderer.shadowMap.needsUpdate = true;
  }).catch((e) => console.warn("The trees could not be loaded.", e));

  // ---------- 2. water body and thin lines at the layer boundaries ----------
  const uBand = { value: new THREE.Vector2(0, 0) };    // top and bottom of the active layer
  for (const near of [false, true]) {
    const body = new THREE.Mesh(terrain.waterWalls, bodyMaterial({ uTime, uBand, span: SPAN, near }));
    body.renderOrder = near ? 6 : 1;    // far sides behind the data layer, near sides in front
    scene.add(body);
  }
  const bands = BANDS.filter((b) => b.from < maxDepth).map((b) => {
    const top = yOf(b.from), bottom = yOf(Math.min(b.to, maxDepth));
    const line = new THREE.LineSegments(
      terrain.contour(top === 0 ? -0.004 : top),
      new THREE.LineBasicMaterial({ color: new THREE.Color(b.color).lerp(new THREE.Color("#ffffff"), 0.45), transparent: true })
    );
    line.renderOrder = 7;
    scene.add(line);
    return { id: b.id, top, bottom, line };
  });

  // ---------- 3. water surface ----------
  const normals = makeWaveNormals();
  const surfaceGeo = new THREE.PlaneGeometry(W, H);
  surfaceGeo.rotateX(-Math.PI / 2);
  // v = 0 is the south edge, which is the first row of the coast map
  const surface = new THREE.Mesh(surfaceGeo, surfaceMaterial({
    uTime, normals, coastMap: terrain.coastMap, coastRange: terrain.coastRange, sunDir: glint,
  }));
  surface.renderOrder = 8;
  scene.add(surface);

  // ---------- 4. the glowing data slice at the selected depth ----------
  const sliceTex = new THREE.DataTexture(new Uint8Array(nx * ny * 4), nx, ny, THREE.RGBAFormat);
  sliceTex.colorSpace = THREE.SRGBColorSpace;
  sliceTex.magFilter = sliceTex.minFilter = THREE.LinearFilter;
  const sliceGeo = new THREE.PlaneGeometry(W, H);
  {
    // cell centres sit on the block edges, so stop half a texel short of the texture border
    const uv = sliceGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (uv.getX(i) * (nx - 1) + 0.5) / nx, (uv.getY(i) * (ny - 1) + 0.5) / ny);
    }
  }
  const slice = new THREE.Mesh(sliceGeo, new THREE.MeshBasicMaterial({
    map: sliceTex, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false,
  }));
  slice.rotation.x = -Math.PI / 2;
  slice.renderOrder = 3;
  const frame = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.PlaneGeometry(W, H)),
    new THREE.LineBasicMaterial({ color: 0x7df9ff })
  );
  frame.rotation.x = -Math.PI / 2;
  frame.renderOrder = 4;
  scene.add(slice, frame);

  const ranges = {};
  function paintSlice() {
    ranges[state.variable] ??= rangeOf(data, state.variable);
    const [lo, hi] = ranges[state.variable];
    const vals = layerValues(data, state.variable, state.layer);
    const px = sliceTex.image.data;
    px.fill(0);
    const paint = (k, v) => {
      const c = colorAt(state.variable, (v - lo) / (hi - lo || 1));
      px[k * 4] = c[0]; px[k * 4 + 1] = c[1]; px[k * 4 + 2] = c[2]; px[k * 4 + 3] = 255;
    };
    for (let k = 0; k < vals.length; k++) {
      if (vals[k] != null) { paint(k, vals[k]); continue; }
      // Carry the colour one cell past the edge: the finer seabed then cuts the layer
      // along a smooth line. This only affects the picture, not the values shown.
      const x = k % nx, y = (k / nx) | 0;
      let sum = 0, count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (x + dx < 0 || x + dx >= nx || y + dy < 0 || y + dy >= ny) continue;
          const v = vals[k + dy * nx + dx];
          if (v != null) { sum += v; count++; }
        }
      }
      if (count) paint(k, sum / count);
    }
    sliceTex.needsUpdate = true;
    slice.position.y = frame.position.y = yOf(depths[state.layer]) + 0.012;    // clear of a seabed at the same depth
  }
  function updateBands() {
    const active = bandOf(depths[state.layer]).id;
    bands.forEach((b) => {
      b.line.material.opacity = b.id === active ? 0.95 : 0.4;
      if (b.id === active) uBand.value.set(b.top, b.bottom);
    });
  }

  // ---------- 5. depth ruler ----------
  const ruler = new THREE.Group();
  const rx = -W / 2 - 0.6, rz = H / 2 + 0.2;
  ruler.add(mkLine([[rx, 0, rz], [rx, -SPAN, rz]], 0x7dd3fc, 0.8));
  const ticks = [0, 200, 1000, 4000, Math.floor(maxDepth / 100) * 100].filter((d, i, a) => d <= maxDepth && a.indexOf(d) === i);
  ticks.forEach((d) => {
    const y = yOf(d);
    ruler.add(mkLine([[rx, y, rz], [rx + 0.25, y, rz]], 0x7dd3fc, 0.8));
    const l = makeLabel(`${d.toLocaleString()} m`, { scale: 0.8 });
    l.position.set(rx - 0.75, y, rz);
    ruler.add(l);
  });
  const title = makeLabel("Depth", { scale: 0.9 });
  title.position.set(rx - 0.75, 0.75, rz);
  ruler.add(title);
  scene.add(ruler);

  // ---------- 6. a small ship on the surface ----------
  const ship = new THREE.Group();
  const part = (geo, color, x, y, z) => {
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    ship.add(m);
  };
  part(new THREE.BoxGeometry(1.1, 0.2, 0.42), 0x16365c, 0, 0.1, 0);
  part(new THREE.BoxGeometry(0.9, 0.1, 0.36), 0xe8eef4, 0, 0.25, 0);
  part(new THREE.BoxGeometry(0.38, 0.26, 0.3), 0xf5f8fb, -0.12, 0.43, 0);
  part(new THREE.BoxGeometry(0.2, 0.16, 0.26), 0x1d3a5e, -0.12, 0.64, 0);
  part(new THREE.CylinderGeometry(0.012, 0.012, 0.4), 0xcfd8e3, -0.12, 0.85, 0);
  part(new THREE.SphereGeometry(0.07), 0xffffff, -0.12, 1.08, 0);
  ship.scale.setScalar(0.42);
  // Anchored to open water: the hull (about 0.5 long) must be clear of every coast.
  const berth = terrain.openWater(-0.2 * W, -0.14 * H, 0.45);
  if (berth) {
    ship.position.set(berth.x, 0, berth.z);
    scene.add(ship);
  }

  // ---------- 7. current streaks on the slice (bright head, fading tail) ----------
  const fpos = new Float32Array(N * 6), fcol = new Float32Array(N * 6);
  for (let i = 0; i < N; i++) fcol.set([0.55, 0.9, 1], i * 6 + 3);
  const fg = new THREE.BufferGeometry();
  fg.setAttribute("position", new THREE.BufferAttribute(fpos, 3));
  fg.setAttribute("color", new THREE.BufferAttribute(fcol, 3));
  const streaks = new THREE.LineSegments(fg, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  streaks.frustumCulled = false;    // the positions change every frame
  streaks.renderOrder = 5;
  scene.add(streaks);
  const gx = new Float32Array(N), gy = new Float32Array(N), age = new Uint16Array(N);
  function stepFlow() {
    streaks.visible = state.flow && hasVariable(data, "speed");
    if (!streaks.visible) return;
    const u = data.vars.uo.layers[state.layer], v = data.vars.vo.layers[state.layer];
    const y = yOf(depths[state.layer]) + 0.05;
    for (let i = 0; i < N; i++) {
      const inside = gx[i] >= 0 && gx[i] <= nx - 1 && gy[i] >= 0 && gy[i] <= ny - 1;
      const k = inside ? Math.round(gy[i]) * nx + Math.round(gx[i]) : -1;
      const uu = k >= 0 ? u[k] : null, vv = k >= 0 ? v[k] : null;
      let tx = 0, ty = 0;
      if (age[i] === 0 || uu == null || vv == null) {
        gx[i] = Math.random() * (nx - 1); gy[i] = Math.random() * (ny - 1); age[i] = 60 + Math.random() * 120;
      } else {
        gx[i] += uu * FLOW_SPEED; gy[i] += vv * FLOW_SPEED; age[i]--;
        tx = uu * TAIL; ty = vv * TAIL;
      }
      const tailX = Math.min(nx - 1, Math.max(0, gx[i] - tx)), tailY = Math.min(ny - 1, Math.max(0, gy[i] - ty));
      const headX = Math.min(nx - 1, Math.max(0, gx[i])), headY = Math.min(ny - 1, Math.max(0, gy[i]));
      fpos.set([xOf(tailX), y, zOf(tailY), xOf(headX), y, zOf(headY)], i * 6);
    }
    fg.attributes.position.needsUpdate = true;
  }

  // ---------- 8. ring and label at the selected point ----------
  let marker = null, halo = null;
  function placeMarker() {
    if (marker) { scene.remove(marker); disposeTree(marker); marker = null; halo = null; }
    const c = state.point;
    if (!c) return;
    const g = new THREE.Group();
    g.position.set(xOf(indexOf(lons, c.lon)), yOf(depths[state.layer]), zOf(indexOf(lats, c.lat)));
    const flat = (geo, opacity) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: 0x7df9ff, transparent: true, opacity, side: THREE.DoubleSide, depthTest: false,
      }));
      m.rotation.x = -Math.PI / 2; m.renderOrder = 11;
      return m;
    };
    halo = flat(new THREE.CircleGeometry(0.45, 40), 0.25);
    g.add(flat(new THREE.RingGeometry(0.16, 0.24, 40), 0.95), halo);
    const stem = mkLine([[0, 0, 0], [0, 1.0, 0]], 0x7df9ff, 0.9);
    stem.material.depthTest = false; stem.renderOrder = 11;
    g.add(stem);
    const label = makeLabel(bandOf(depths[state.layer]).name, { bg: "rgba(8,30,52,.92)", scale: 0.85 });
    label.position.set(0, 1.3, 0);
    g.add(label);
    scene.add(g);
    marker = g;
  }

  // ---------- click to pick a point ----------
  const ray = new THREE.Raycaster();
  let down = null;
  const onDown = (e) => { down = [e.clientX, e.clientY]; };
  const onUp = (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;   // it was a drag
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects([slice, ground, rock])[0];
    if (hit?.object !== slice) return;     // land, seabed or nothing is in front of the layer
    opts.onPoint?.({ lat: valueAt(lats, hit.uv.y * ny - 0.5), lon: valueAt(lons, hit.uv.x * nx - 0.5) });
  };
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointerup", onUp);

  // The page scrolls, so a plain wheel must not be caught by the model.
  const onWheel = (e) => {
    if (e.ctrlKey || e.metaKey || document.fullscreenElement) return;
    e.stopPropagation();
    opts.onBlockedZoom?.();
  };
  container.addEventListener("wheel", onWheel, { capture: true, passive: true });

  // ---------- loop and resize ----------
  let visible = true;    // nothing is drawn while the model is scrolled out of view
  const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
  io.observe(container);
  let raf, lastAz = -9;
  (function loop() {
    raf = requestAnimationFrame(loop);
    if (!visible) return;
    const t = performance.now() / 1000;
    uTime.value = t % 3600;     // keeps shader precision over long sessions
    ship.position.y = Math.sin(t * 1.2 + 1) * 0.012;
    ship.rotation.z = Math.sin(t * 0.9) * 0.04;
    if (halo) halo.material.opacity = 0.2 + 0.12 * Math.sin(t * 3);
    stepFlow();
    controls.update();
    const az = controls.getAzimuthalAngle();
    if (Math.abs(az - lastAz) > 0.005) { lastAz = az; opts.onAzimuth?.(az); }
    renderer.render(scene, camera);
  })();
  const ro = new ResizeObserver(() => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  });
  ro.observe(container);

  paintSlice(); updateBands(); placeMarker();

  return {
    setVariable(v) { state.variable = v; state.flow = v === "speed"; paintSlice(); },
    setLayer(i) { state.layer = i; paintSlice(); updateBands(); placeMarker(); },
    setPoint(p) { state.point = p; placeMarker(); },
    zoom(factor) { controls.dollyIn(factor); },
    resetView() { goHome(); controls.target.copy(TARGET); },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      container.removeEventListener("wheel", onWheel, { capture: true });
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      disposeTree(scene);
      normals.dispose();
      groundMaps.dispose();
      terrain.coastMap.dispose();
      renderer.dispose();
      renderer.forceContextLoss();    // browsers allow only a few 3D views at a time
      container.removeChild(renderer.domElement);
    },
  };
}