import { useState } from "react";
import { fmtDepth, fmtLat, fmtLon, readNumber } from "@/lib/format";
import { MAX_PLACES, useTemperature } from "@/lib/temperature";

const EMPTY = { n: "", s: "", e: "", w: "", depth: "" };
const OPPOSITE = { n: "s", s: "n", e: "w", w: "e" };

// One filled box of a pair -> signed degrees, or an error text.
function readPair(form, plus, minus, max, words) {
  const key = form[plus].trim() ? plus : minus, text = form[key];
  if (!text.trim()) return { error: `Fill in ${words}` };
  const v = readNumber(text);
  if (v == null || v < 0 || v > max) return { error: `Enter degrees from 0 to ${max}` };
  return { value: key === plus ? v : -v };
}

function check(form, { bounds: b, depths }) {
  const errors = {}, deepest = depths[depths.length - 1];
  const lat = readPair(form, "n", "s", 90, "N or S"), lon = readPair(form, "e", "w", 180, "E or W");
  if (lat.error) errors.lat = lat.error;
  else if (lat.value < b.south || lat.value > b.north) errors.lat = `The file covers ${fmtLat(b.south, 1)} to ${fmtLat(b.north, 1)}`;
  let x = lon.value;
  if (lon.error) errors.lon = lon.error;
  else {
    x = [x, x + 360, x - 360].find((v) => v >= b.west && v <= b.east);      // files may count 0–360
    if (x == null) errors.lon = `The file covers ${fmtLon(b.west, 1)} to ${fmtLon(b.east, 1)}`;
  }
  const z = readNumber(form.depth);
  if (z == null) errors.depth = "Enter a depth in metres";
  else if (z < 0 || z > deepest) errors.depth = `The file covers 0 to ${fmtDepth(deepest)}`;
  return { errors, asked: { lat: lat.value, lon: x, depth: z } };
}

function Box({ id, label, unit, hint, value, onChange, error, errorId }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs opacity-80">{label}</label>
      <div className={`flex items-center rounded-lg border bg-white focus-within:outline-2 focus-within:outline-cyan-500 dark:bg-slate-950/60 ${error ? "border-rose-500" : "border-slate-900/20 dark:border-cyan-300/25"}`}>
        <input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} placeholder={hint}
          onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={error ? errorId : undefined}
          className="w-full min-w-0 bg-transparent px-3 py-2 text-sm outline-none placeholder:opacity-40" />
        <span className="pr-3 text-sm opacity-60" aria-hidden="true">{unit}</span>
      </div>
    </div>
  );
}

const Problem = ({ id, text }) => text ? <p id={id} className="pt-1 text-xs text-rose-700 dark:text-rose-300">{text}</p> : null;

export default function PlaceForm({ data }) {
  const add = useTemperature((s) => s.add);
  const full = useTemperature((s) => s.places.length >= MAX_PLACES);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  // a place is either north or south, and either east or west: typing in one box empties the other
  const change = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value, ...(OPPOSITE[key] && value && { [OPPOSITE[key]]: "" }) }));
    setErrors({});
  };
  async function submit(e) {
    e.preventDefault();
    const { errors: wrong, asked } = check(form, data);
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    setBusy(true);
    const message = await add(data, asked);
    setBusy(false);
    if (message) setErrors({ form: message });
    else setForm({ ...EMPTY, depth: form.depth });      // ready for the next place at the same depth
  }
  const box = (key, label, hint, group) => (
    <Box id={`temp-${key}`} label={label} unit={key === "depth" ? "m" : "°"} hint={hint} value={form[key]}
      onChange={change(key)} error={errors[group]} errorId={`temp-${group}-error`} />
  );

  return (
    <form onSubmit={submit} noValidate className="panel px-5 py-4" aria-label="Add a place">
      <h2 className="text-lg font-semibold">Find the temperature of a place</h2>
      <p className="pb-3 text-sm opacity-70">Fill in north or south, east or west, and a depth. Add up to {MAX_PLACES} places to compare them.</p>
      <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_2fr_1fr_auto]">
        <div>
          <div className="grid grid-cols-2 gap-3">{box("n", "North (N)", "12.5", "lat")}{box("s", "South (S)", "", "lat")}</div>
          <Problem id="temp-lat-error" text={errors.lat} />
        </div>
        <div>
          <div className="grid grid-cols-2 gap-3">{box("e", "East (E)", "88", "lon")}{box("w", "West (W)", "", "lon")}</div>
          <Problem id="temp-lon-error" text={errors.lon} />
        </div>
        <div>{box("depth", "Depth", "100", "depth")}<Problem id="temp-depth-error" text={errors.depth} /></div>
        <button disabled={busy || full} className="rounded-lg bg-cyan-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 lg:mt-5">
          {busy ? "Searching…" : "Add place"}
        </button>
      </div>
      {errors.form && <p role="alert" className="pt-3 text-sm text-rose-700 dark:text-rose-300">{errors.form}</p>}
      {full && <p className="pt-3 text-sm opacity-70">You have {MAX_PLACES} places. Remove one to add another.</p>}
    </form>
  );
}
