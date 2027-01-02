import { create } from "zustand";
import { fetchPoint } from "@/lib/api";
import { fmtPoint } from "@/lib/format";

export const MAX_PLACES = 6;
export const RANGES = [200, 1000, Infinity];       // how deep the graphs reach, in metres; Infinity = down to the seabed

// Checked for colour-blind readers and contrast on both backgrounds. A place keeps its colour until it is removed.
const SERIES = {
  light: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17"],
  dark: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23"],
};
export const chartTheme = (dark) => dark
  ? { series: SERIES.dark, surface: "#08182a", text: "#e6f4f8", muted: "#9fb6c6", grid: "#1b3147" }
  : { series: SERIES.light, surface: "#ffffff", text: "#0f172a", muted: "#52657a", grid: "#dfe7ee" };

// Temperature at an exact depth: a straight line between the two nearest levels.
// The server does the same when it saves a comparison (temperature_at in ocean_data.py).
export function temperatureAt(depths, temps, depth) {
  let last = -1;
  temps.forEach((t, i) => { if (t != null) last = i; });
  if (last < 0 || depth > depths[last]) return null;      // below the deepest level with water
  if (depth <= depths[0]) return temps[0];
  const i = depths.findIndex((d) => d >= depth);
  if (temps[i] == null || temps[i - 1] == null) return null;
  return temps[i - 1] + ((depth - depths[i - 1]) / (depths[i] - depths[i - 1])) * (temps[i] - temps[i - 1]);
}

export const nearestLevel = (depths, depth) =>
  depths.reduce((best, d, i) => (Math.abs(d - depth) < Math.abs(depths[best] - depth) ? i : best), 0);

const EMPTY = { places: [], focus: null, depth: 0, range: 200 };

// The places being compared. They stay while you look at other pages, until a new file is loaded.
export const useTemperature = create((set, get) => ({
  ...EMPTY,
  reset: () => set(EMPTY),
  setFocus: (focus) => set({ focus }),
  setRange: (range) => set({ range }),
  // the graphs always reach at least as deep as the chosen depth
  setDepth: (depth) => set((s) => ({ depth, range: RANGES.find((r) => r >= Math.max(depth, s.range)) })),

  // Returns an error message, or nothing when the place was added.
  async add(data, asked) {
    if (get().places.length >= MAX_PLACES) return `You can compare up to ${MAX_PLACES} places. Remove one first.`;
    let found;
    try {
      found = await fetchPoint(data.id, asked);
    } catch (e) {
      return e.message;
    }
    const { places, setDepth } = get();
    if (places.length >= MAX_PLACES) return `You can compare up to ${MAX_PLACES} places. Remove one first.`;
    setDepth(asked.depth);
    const same = places.find((p) => p.lat === found.lat && p.lon === found.lon);
    if (same) {
      set({ focus: same.slot });
      return `This is the same data cell as place ${same.letter}, which is already in the list.`;
    }
    const slot = [0, 1, 2, 3, 4, 5].find((n) => places.every((p) => p.slot !== n));
    const place = {
      slot, letter: "ABCDEF"[slot], lat: found.lat, lon: found.lon, asked: { lat: asked.lat, lon: asked.lon },
      temps: found.values.thetao, deepest: found.deepest, mixedLayer: found.mixedLayer, thermocline: found.thermocline,
    };
    place.name = `${place.letter} · ${fmtPoint(place)}`;
    set({ places: [...places, place].sort((a, b) => a.slot - b.slot), focus: slot });
  },
  // switch a place on or off in the comparison graph
  toggle: (slot) => set((s) => ({ places: s.places.map((p) => (p.slot === slot ? { ...p, hidden: !p.hidden } : p)) })),
  remove: (slot) => set((s) => {
    const places = s.places.filter((p) => p.slot !== slot);
    return { places, focus: s.focus === slot ? places[0]?.slot ?? null : s.focus };
  }),
}));
