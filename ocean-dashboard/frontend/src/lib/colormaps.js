// Deep navy -> cyan -> a warm or bright end, matching the site theme.
const RAMPS = {
  thetao: ["#0b2a4a", "#22d3ee", "#fb923c"],
  so: ["#0b2a4a", "#2dd4bf", "#f0fdfa"],
  speed: ["#0b2a4a", "#22d3ee", "#ecfeff"],
};
export const LABEL = {
  thetao: ["Temperature", "°C"],
  so: ["Salinity", "PSU"],
  speed: ["Current speed", "m/s"],
};

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const PARSED = Object.fromEntries(Object.entries(RAMPS).map(([k, v]) => [k, v.map(rgb)]));

export function colorAt(variable, t) {
  const [a, b, c] = PARSED[variable];
  t = Math.min(1, Math.max(0, t));
  const [p, q, u] = t < 0.5 ? [a, b, t * 2] : [b, c, (t - 0.5) * 2];
  return p.map((x, i) => Math.round(x + (q[i] - x) * u));
}
export const gradientCss = (v) => `linear-gradient(to right, ${RAMPS[v].join(", ")})`;

export function layerValues(data, variable, i) {
  if (variable !== "speed") return data.vars[variable].layers[i];
  const u = data.vars.uo.layers[i], v = data.vars.vo.layers[i];
  return u.map((a, k) => (a == null || v[k] == null ? null : Math.hypot(a, v[k])));
}
export function rangeOf(data, variable) {
  if (variable !== "speed") return [data.vars[variable].min, data.vars[variable].max];
  let max = 0;
  for (let i = 0; i < data.depths.length; i++)
    for (const x of layerValues(data, "speed", i)) if (x != null && x > max) max = x;
  return [0, max || 1];
}

// Depth is squashed with a square root so the top layers stay visible.
export const DEPTH_SPAN = 6;
export const layerY = (data, i) =>
  -Math.sqrt(data.depths[i] / data.depths[data.depths.length - 1]) * DEPTH_SPAN;