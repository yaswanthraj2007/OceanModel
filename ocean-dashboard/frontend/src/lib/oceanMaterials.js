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

      float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
      vec3 R = reflect(-V, N);
      vec3 sky = mix(vec3(0.30, 0.52, 0.66), vec3(0.05, 0.19, 0.38), clamp(R.y, 0.0, 1.0));
      float toSun = max(dot(R, uSun), 0.0);
      float glint = pow(toSun, 420.0) * 0.55 + pow(toSun, 40.0) * 0.10;

      vec2 coast = texture2D(uCoast, vUv).rg;
      float shore = coast.r * uCoastRange;
      vec3 body = mix(vec3(0.05, 0.52, 0.50), vec3(0.008, 0.13, 0.25), smoothstep(0.05, 0.6, coast.g));
      body *= 0.8 + 0.5 * max(dot(N, uSun), 0.0);

      // foam: a broken rim on the coast and two fainter lines rolling in
      float rough = noise(p * 14.0 + t * 0.25) * 0.6 + noise(p * 31.0 - t * 0.35) * 0.4;
      float rim = 1.0 - smoothstep(0.02, 0.10, shore + (rough - 0.5) * 0.09);
      float roll = smoothstep(0.80, 1.0, sin(shore * 34.0 + t * 1.1 + rough * 2.5)) * (1.0 - smoothstep(0.06, 0.30, shore));
      float foam = clamp(rim * 0.85 + roll * 0.55 * smoothstep(0.35, 0.7, rough), 0.0, 1.0);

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

// Land and seabed: lit vertex colours, darkened by the water above, caustics in the shallows.
export function terrainMaterial({ uTime, span }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime;
    s.uniforms.uSpan = { value: span };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGround;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = position;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uTime, uSpan; varying vec3 vGround;${CAUSTICS}${DEPTH_COLOR}`)
      .replace("#include <opaque_fragment>", `
        float under = max(-vGround.y, 0.0);
        if (under > 0.0) {
          float f = under / uSpan;
          // light falls from above: none on cliffs, where the pattern would smear into streaks
          float flatness = abs(normalize(cross(dFdx(vGround), dFdy(vGround))).y);
          outgoingLight += vec3(0.5, 0.9, 0.8) * caustics(vGround.xz * 0.8, uTime * 0.45) * exp(-under * 2.5) * 0.22 * smoothstep(0.5, 0.95, flatness);
          outgoingLight = mix(outgoingLight, depthColor(f), smoothstep(0.0, 0.9, f) * 0.6);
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
      vec3 sediment = mix(vec3(0.20, 0.145, 0.085), vec3(0.055, 0.052, 0.050), smoothstep(0.0, 2.2, -vGround));
      vec3 basalt = mix(vec3(0.030, 0.029, 0.031), vec3(0.008, 0.009, 0.013), smoothstep(-0.5, uBase, vY));
      vec3 color = mix(sediment, basalt, smoothstep(0.04, 0.55, below + (strata - 0.5) * 0.12));
      color *= 0.75 + 0.5 * strata;
      gl_FragColor = vec4(color, 1.0);
      #include <colorspace_fragment>
    }`,
});
