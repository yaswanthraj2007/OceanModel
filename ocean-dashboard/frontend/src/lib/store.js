import { create } from "zustand";
import { fetchPoint } from "@/lib/api";
import { defaultPoint, hasVariable, initialLayer } from "@/lib/layers";

// The one selected point, depth and variable that the model, maps, cards and panels share.
//
// profile.status: "loading" | "ready" | "error" | "gone" (the server no longer has the file)
// profile.value keeps the previous point while a new one loads, so the page does not flicker.
const EMPTY = { status: "loading", value: null, message: "" };
let latest = 0;    // only the answer to the newest request counts

export const useOcean = create((set, get) => ({
  data: null,
  point: null,
  depthIndex: 0,
  variable: "thetao",
  profile: EMPTY,
  asked: null,      // { lat, lon, depth } typed in the search boxes, while its result is selected

  loadData(data) {
    set({
      data,
      point: null,
      depthIndex: initialLayer(data),
      variable: ["thetao", "so", "speed"].find((v) => hasVariable(data, v)) ?? "thetao",
      profile: EMPTY,
    });
    get().selectPoint(defaultPoint(data, initialLayer(data)));
  },
  setDepthIndex: (depthIndex) => set({ depthIndex, asked: null }),
  // Select the measured point and depth level closest to a typed position.
  search(asked) {
    const { depths } = get().data;
    let depthIndex = 0;
    depths.forEach((d, i) => { if (Math.abs(d - asked.depth) < Math.abs(depths[depthIndex] - asked.depth)) depthIndex = i; });
    return get().selectPoint({ lat: asked.lat, lon: asked.lon }, { depthIndex, asked });
  },
  setVariable: (variable) => set({ variable }),

  // `extra` is stored together with the point, once the server has found it
  async selectPoint(point, extra = {}) {
    const { data, point: before } = get();
    const request = ++latest;
    set((s) => ({ point, asked: null, profile: { ...s.profile, status: "loading", message: "" } }));
    try {
      const value = await fetchPoint(data.id, point);
      if (request !== latest) return;
      // the server answers with the exact grid cell it used
      set({ point: { lat: value.lat, lon: value.lon }, profile: { status: "ready", value, message: "" }, ...extra });
    } catch (e) {
      if (request !== latest) return;
      const old = get().profile.value;
      if (e.status === 404 && old) {      // clicked on land: stay at the point we had
        set({ point: { lat: old.lat, lon: old.lon }, profile: { status: "ready", value: old, message: e.message } });
      } else {
        set({ point: before ?? point, profile: { status: e.status === 410 ? "gone" : "error", value: old, message: e.message, failed: [point, extra] } });
      }
    }
  },
  retry() {
    const { profile, point, selectPoint } = get();
    selectPoint(...(profile.failed ?? [point]));
  },
}));
