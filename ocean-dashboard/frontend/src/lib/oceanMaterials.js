import * as THREE from "three";

// Shaders for the water surface, the water body, the seabed and the cut-away rock.
// All of them share one `uTime` uniform, which the scene advances every frame.

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
`;
// Bright moving web of light, as on the floor of a pool.
const CAUSTICS = /* glsl */ `
  float caustics(vec2 uv, float t) {
    vec2 p = mod(uv * 6.28318, 6.28318) - 250.0, i = p;
    float c = 1.0;
    for (int n = 0; n < 4; n++) {
      float s = t * (1.0 - 3.5 / float(n + 1));
      i = p + vec2(cos(s - i.x) + sin(s + i.y), sin(s - i.y) + cos(s + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + s) / 0.005), p.y / (cos(i.y + s) / 0.005)));
    }
    c = 1.17 - pow(c / 4.0, 1.4);
    return clamp(pow(abs(c), 8.0), 0.0, 1.0);
  }
`;
// Turquoise at the surface to near-black at the bottom (f = 0..1 of the block height).
const DEPTH_COLOR = /* glsl */ `
  vec3 depthColor(float f) {
    vec3 c = mix(vec3(0.045, 0.55, 0.56), vec3(0.010, 0.20, 0.34), smoothstep(0.0, 0.25, f));
    c = mix(c, vec3(0.004, 0.045, 0.12), smoothstep(0.2, 0.6, f));
    return mix(c, vec3(0.001, 0.006, 0.018), smoothstep(0.55, 1.0, f));
  }
`;

// Tileable wave normal map, generated here so that no image file is needed.
export function makeWaveNormals(size = 256) {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const waves = Array.from({ length: 36 }, () => {
    const a = rnd() * Math.PI * 2, f = 2 + rnd() * 13;
    // whole numbers of waves per tile, so the edges match
    return { x: Math.round(Math.cos(a) * f), y: Math.round(Math.sin(a) * f), phase: rnd() * Math.PI * 2, slope: 0.35 / Math.sqrt(f) };
  });
  const px = new Uint8Array(size * size * 4), v = new THREE.Vector3();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let dx = 0, dy = 0;
      for (const w of waves) {
        const s = Math.cos(((w.x * x + w.y * y) / size) * Math.PI * 2 + w.phase) * w.slope, len = Math.hypot(w.x, w.y) || 1;
        dx += (s * w.x) / len; dy += (s * w.y) / len;
      }
      v.set(-dx, -dy, 1).normalize();
      px.set([(v.x * 0.5 + 0.5) * 255, (v.y * 0.5 + 0.5) * 255, (v.z * 0.5 + 0.5) * 255, 255], (y * size + x) * 4);
    }
  }
  const tex = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;   // mipmaps stop far waves from flickering
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// Water surface: scrolling normal maps (the technique of the three.js Water add-on),
// sky and sun reflection, and foam along the coast. It stays see-through from above
// so the data layer below remains readable, which the opaque add-on does not allow.
export const surfaceMaterial = ({ uTime, normals, coastMap, coastRange, sunDir }) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: {
    uTime, uNormals: { value: normals }, uCoast: { value: coastMap },
    uCoastRange: { value: coastRange }, uSun: { value: sunDir.clone().normalize() },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv; varying vec3 vWorld;
    void main() {
      vUv = uv;
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uCoastRange;
    uniform sampler2D uNormals, uCoast;
    uniform vec3 uSun;
    varying vec2 vUv; varying vec3 vWorld;
    ${NOISE}
    vec3 wave(vec2 uv) { return texture2D(uNormals, uv).xyz * 2.0 - 1.0; }
    void main() {
      vec2 p = vWorld.xz;
      float t = uTime;
      vec3 n = wave(p * 0.47 + vec2(t * 0.010, t * 0.006)) + wave(p * 0.61 - vec2(t * 0.008, -t * 0.011))
             + wave(p * 1.33 + vec2(-t * 0.021, t * 0.016)) * 0.6 + wave(p * 1.90 + vec2(t * 0.018, -t * 0.024)) * 0.4;
      vec3 N = normalize(vec3(n.x * 0.2, n.z, n.y * 0.2));
      vec3 V = normalize(cameraPosition - vWorld);
      if (V.y < 0.0) N = -N;

      float fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
      vec3 R = reflect(-V, N);
      vec3 sky = mix(vec3(0.30, 0.58, 0.76), vec3(0.06, 0.23, 0.47), clamp(R.y * 1.2, 0.0, 1.0));
      float toSun = max(dot(R, uSun), 0.0);
      float glint = pow(toSun, 380.0) * 0.60 + pow(toSun, 30.0) * 0.09;

      vec2 coast = texture2D(uCoast, vUv).rg;
      float shore = coast.r * uCoastRange;
      vec3 body = mix(vec3(0.05, 0.52, 0.50), vec3(0.008, 0.13, 0.25), smoothstep(0.05, 0.6, coast.g));
      body *= 0.8 + 0.5 * max(dot(N, uSun), 0.0);

      // foam: a broken rim on the coast and two fainter lines rolling in
      float rough = noise(p * 14.0 + t * 0.25) * 0.6 + noise(p * 31.0 - t * 0.35) * 0.4;
      float rim = 1.0 - smoothstep(0.01, 0.065, shore + (rough - 0.5) * 0.07);
      float roll = smoothstep(0.80, 1.0, sin(shore * 34.0 + t * 1.1 + rough * 2.5)) * (1.0 - smoothstep(0.06, 0.30, shore));
      float foam = clamp(rim * 0.7 + roll * 0.28 * smoothstep(0.35, 0.7, rough), 0.0, 1.0);

      vec3 color = mix(body, sky, fresnel) + vec3(1.0, 0.93, 0.78) * glint;
      color = mix(color, vec3(0.86, 0.94, 0.95), foam);
      float alpha = clamp(0.34 + fresnel * 0.5 + glint * 0.6 + foam * 0.6, 0.0, 0.96);
      gl_FragColor = vec4(color, alpha);
      #include <colorspace_fragment>
    }`,
});

// Water body, drawn on the four sides of the block. The far sides are nearly opaque;
// the near ones are thin so that the data layer inside stays visible.
export const bodyMaterial = ({ uTime, span, near, uBand }) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: near ? THREE.FrontSide : THREE.BackSide,
  uniforms: { uTime, uBand, uSpan: { value: span }, uNear: { value: near ? 1 : 0 } },
  vertexShader: /* glsl */ `
    attribute float along;
    varying float vAlong, vY;
    void main() {
      vAlong = along; vY = position.y;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uSpan, uNear;
    uniform vec2 uBand;
    varying float vAlong, vY;
    ${NOISE}${CAUSTICS}${DEPTH_COLOR}
    void main() {
      float d = max(-vY, 0.0), f = d / uSpan;
      vec3 color = depthColor(f);
      float s = vAlong + d * 0.35;     // the rays lean with the sun
      float rays = noise(vec2(s * 2.6, uTime * 0.12)) * noise(vec2(s * 6.5 + 20.0, uTime * 0.2));
      rays = smoothstep(0.22, 0.75, rays) * exp(-d * 1.1);
      float web = caustics(vec2(vAlong, d * 1.6) * 0.55, uTime * 0.45) * exp(-d * 5.0);
      color += vec3(0.30, 0.75, 0.70) * rays * 0.34 + vec3(0.55, 0.95, 0.85) * web * 0.30;
      float inBand = step(uBand.y, vY) * step(vY, uBand.x);
      color *= 1.0 + inBand * 0.25;
      float alpha = mix(mix(0.86, 0.97, f), mix(0.34, 0.62, f), uNear) + rays * 0.12;
      gl_FragColor = vec4(color, alpha);
      #include <colorspace_fragment>
    }`,
});

// The four ground textures, painted in Blender. `uReady` stays 0 until all of them are
// loaded; until then, or if one fails, the land shows its plain vertex colours.
export function loadGround(anisotropy) {
  const uReady = { value: 0 }, manager = new THREE.LoadingManager();
  let failed = false;
  manager.onError = () => { failed = true; };
  manager.onLoad = () => { if (!failed) uReady.value = 1; };
  const loader = new THREE.TextureLoader(manager), maps = {};
  for (const name of ["sand", "grass", "rock", "snow"]) {
    const t = loader.load(`${import.meta.env.BASE_URL}textures/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    maps[name] = t;
  }
  return { uReady, maps, dispose: () => Object.values(maps).forEach((t) => t.dispose()) };
}

// Land: sand, grass, rock and snow, chosen by height, slope and climate.
// Seabed: vertex colours, darkened by the water above, with caustics in the shallows.
export function terrainMaterial({ uTime, span, ground }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime;
    s.uniforms.uSpan = { value: span };
    s.uniforms.uReady = ground.uReady;
    for (const [name, map] of Object.entries(ground.maps)) s.uniforms[`t_${name}`] = { value: map };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 climate; varying vec3 vGround, vClimate, vUp;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = position; vClimate = climate; vUp = normal;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uTime, uSpan, uReady; varying vec3 vGround, vClimate, vUp;
        uniform sampler2D t_sand, t_grass, t_rock, t_snow;
        float gRelief = 0.0;
        ${NOISE}${CAUSTICS}${DEPTH_COLOR}
        // two scales of one texture, so that its repetition does not show
        vec3 ground(sampler2D t, vec2 p) { return texture2D(t, p).rgb * 0.6 + texture2D(t, p.yx * 0.31 + 0.37).rgb * 0.4; }
        // projected along three axes, so that cliffs are not smeared
        vec3 cliff(sampler2D t, vec3 p, vec3 n) {
          vec3 w = pow(abs(n), vec3(3.0)); w /= w.x + w.y + w.z;
          return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z;
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        {
          vec3 up = normalize(vUp), p = vGround;
          float rough = noise(p.xz * 9.0) * 0.6 + noise(p.xz * 23.0) * 0.4 - 0.5;
          vec3 sand = ground(t_sand, p.xz * 1.1), grass = ground(t_grass, p.xz * 1.7);
          vec3 rock = cliff(t_rock, p * 1.9, up), snow = ground(t_snow, p.xz * 1.5);
          float h = p.y + rough * 0.05, line = max(vClimate.y, 0.012);    // smoothstep needs two different edges
          vec3 land = mix(grass, sand, smoothstep(0.35, 0.6, vClimate.x));
          float bare = max(smoothstep(line * 0.62, line * 0.85, h), smoothstep(0.72, 0.5, up.y) * smoothstep(0.05, 0.12, p.y));
          land = mix(land, rock, bare);
          land = mix(land, snow, smoothstep(line * 0.92, line * 1.08, h) * smoothstep(0.12, 0.42, up.y));
          land = mix(sand, land, smoothstep(0.62, 0.82, vClimate.z + rough * 0.12));    // beach
          float dry = smoothstep(-0.004, 0.004, p.y) * uReady;
          diffuseColor.rgb = mix(diffuseColor.rgb, land, dry);
          gRelief = dot(land, vec3(0.33)) * dry;
        }`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          // fine relief from the brightness of the textures
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          vec3 r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1);
          vec3 g = sign(det) * (dFdx(gRelief) * r1 + dFdy(gRelief) * r2) * 0.03;
          normal = normalize(abs(det) * normal - g);
        }`)
      .replace("#include <opaque_fragment>", `
        float under = max(-vGround.y, 0.0);
        if (under > 0.0) {
          float f = under / uSpan;
          // light falls from above: none on cliffs, where the pattern would smear into streaks
          float flatness = abs(normalize(cross(dFdx(vGround), dFdy(vGround))).y);
          outgoingLight += vec3(0.5, 0.9, 0.8) * caustics(vGround.xz * 0.8, uTime * 0.45) * exp(-under * 2.5) * 0.22 * smoothstep(0.5, 0.95, flatness);
          outgoingLight = mix(outgoingLight, depthColor(f) * 1.25, 0.30 * smoothstep(0.0, 0.05, f) + 0.45 * smoothstep(0.0, 0.7, f));
        }
        #include <opaque_fragment>`);
  };
  return m;
}

// Cut-away rock under the seabed: level strata, coloured by depth below the ground
// rather than by column, which is what caused the vertical streaks.
export const rockMaterial = ({ baseY }) => new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { uBase: { value: baseY } },
  vertexShader: /* glsl */ `
    attribute float along; attribute float ground;
    varying float vAlong, vGround, vY;
    void main() {
      vAlong = along; vGround = ground; vY = position.y;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uBase;
    varying float vAlong, vGround, vY;
    ${NOISE}
    void main() {
      float below = max(vGround - vY, 0.0);
      float warp = noise(vec2(vAlong * 0.9, vY * 1.2)) * 0.35;
      float strata = noise(vec2(vAlong * 0.25, (vY + warp) * 9.0));
      vec3 sediment = mix(vec3(0.30, 0.22, 0.13), vec3(0.12, 0.11, 0.10), smoothstep(0.0, 2.2, -vGround));
      vec3 basalt = mix(vec3(0.10, 0.088, 0.075), vec3(0.030, 0.028, 0.028), smoothstep(-0.5, uBase, vY));
      basalt *= mix(0.55, 1.7, smoothstep(0.35, 0.7, noise(vec2(vAlong * 0.12, (vY + warp * 0.5) * 21.0))));    // fine beds
      vec3 color = mix(sediment, basalt, smoothstep(0.04, 0.55, below + (strata - 0.5) * 0.12));
      color *= 0.75 + 0.5 * strata;
      gl_FragColor = vec4(color, 1.0);
      #include <colorspace_fragment>
    }`,
});
