// Depth bands shown in the 3D block and the "Layers" panel.
export const BANDS = [
  { id: "surface", name: "Surface Layer", from: 0, to: 200, color: "#22d3ee",
    info: "The sunlit upper ocean. It is warmed by the sun and stirred by wind and waves." },
  { id: "thermocline", name: "Thermocline", from: 200, to: 1000, color: "#3b82f6",
    info: "The thermocline is a transition layer where temperature drops rapidly." },
  { id: "deep", name: "Deep Layer", from: 1000, to: 4000, color: "#1d4ed8",
    info: "Cold, dark water where temperature and salinity change slowly." },
  { id: "abyssal", name: "Abyssal Layer", from: 4000, to: Infinity, color: "#8b5cf6",
    info: "The near-freezing water above the deepest ocean floor." },
];

export const bandOf = (depth) =>
  BANDS.find((b) => depth >= b.from && depth < b.to) ?? BANDS[BANDS.length - 1];

export const fmtRange = (b) =>
  b.to === Infinity
    ? `> ${b.from.toLocaleString()} m`
    : `${b.from.toLocaleString()} – ${b.to.toLocaleString()} m`;

// Index of the first depth layer inside a band (falls back to the surface).
export const firstLayerIn = (data, band) => {
  const i = data.depths.findIndex((d) => d >= band.from && d < band.to);
  return i < 0 ? 0 : i;
};

// Start on the first layer below 200 m so the glowing layer is not just the surface.
export const initialLayer = (data) => {
  const i = data.depths.findIndex((d) => d >= 200);
  return i < 0 ? 0 : i;
};

// "speed" is calculated, so it needs both current components.
export const hasVariable = (data, variable) =>
  variable === "speed" ? !!(data.vars.uo && data.vars.vo) : !!data.vars[variable];

// Layers of any variable the file has; a null there means land or seabed.
export const waterLayers = (data) => Object.values(data.vars)[0].layers;

// One number at one depth and one grid cell (k = y * nx + x), null when there is none.
export function cellValue(data, variable, i, k) {
  if (!hasVariable(data, variable)) return null;
  if (variable !== "speed") return data.vars[variable].layers[i][k];
  const u = data.vars.uo.layers[i][k], v = data.vars.vo.layers[i][k];
  return u == null || v == null ? null : Math.hypot(u, v);
}

// The water cell closest to the middle of the map at a given layer.
export function defaultPoint(data, layer) {
  const water = waterLayers(data)[layer].some((v) => v != null) ? waterLayers(data)[layer] : waterLayers(data)[0];
  let best = Infinity, point = { lat: data.lats[0], lon: data.lons[0] };
  for (let k = 0; k < water.length; k++) {
    if (water[k] == null) continue;
    const x = k % data.nx, y = (k / data.nx) | 0;
    const d = (x - data.nx / 2) ** 2 + (y - data.ny / 2) ** 2;
    if (d < best) { best = d; point = { lat: data.lats[y], lon: data.lons[x] }; }
  }
  return point;
}
