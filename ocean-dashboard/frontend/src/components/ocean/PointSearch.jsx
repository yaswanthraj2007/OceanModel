import { useState } from "react";
import { hasVariable } from "@/lib/layers";
import { NOT_AVAILABLE, distanceKm, fmtDepth, fmtLat, fmtLon, fmtPoint, readAngle, readNumber } from "@/lib/format";
import { useOcean } from "@/lib/store";

const VALUES = [
  { key: "thetao", label: "Temperature", unit: "°C", digits: 2 },
  { key: "so", label: "Salinity", unit: "PSU", digits: 2 },
  { key: "speed", label: "Current speed", unit: "m/s", digits: 3 },
];

// Check the three boxes against what the file covers.
function check({ lat, lon, depth }, { bounds: b, depths }) {
  const errors = {}, deepest = depths[depths.length - 1];
  const y = readAngle(lat, "N", "S");
  if (y == null) errors.lat = "Enter a number, such as -14.5 or 14.5 S";
  else if (y < b.south || y > b.north) errors.lat = `The file covers ${fmtLat(b.south, 1)} to ${fmtLat(b.north, 1)}`;
  let x = readAngle(lon, "E", "W");
  if (x == null) errors.lon = "Enter a number, such as 83 or 83 E";
  else {
    // files count longitude either -180 to 180 or 0 to 360
    x = [x, x + 360, x - 360].find((v) => v >= b.west && v <= b.east);
    if (x == null) errors.lon = `The file covers ${fmtLon(b.west, 1)} to ${fmtLon(b.east, 1)}`;
  }
  const z = readNumber(depth);
  if (z == null) errors.depth = "Enter a number in metres, such as 100";
  else if (z < 0 || z > deepest) errors.depth = `The file covers 0 to ${fmtDepth(deepest)}`;
  return { errors, asked: { lat: y, lon: x, depth: z } };
}

function Box({ id, label, hint, value, onChange, error }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block truncate text-xs opacity-80">{label}</label>
      <input id={id} type="text" autoComplete="off" value={value} placeholder={hint}
        onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
        className={`w-full rounded-lg border bg-slate-950/60 px-3 py-1.5 text-sm text-white placeholder:text-white/40 focus:outline-2 focus:outline-cyan-300 ${error ? "border-rose-400" : "border-cyan-300/25"}`} />
      {error && <p id={`${id}-error`} className="mt-1 text-xs text-rose-300">{error}</p>}
    </div>
  );
}

function Result({ asked }) {
  const data = useOcean((s) => s.data);
  const at = useOcean((s) => s.depthIndex);
  const p = useOcean((s) => s.profile.value);
  const level = data.depths[at], km = distanceKm(asked, p);
  return (
    <div role="status" className="mt-3 border-t border-white/10 pt-3 text-sm">
      <p className="opacity-80">
        Nearest data: {fmtPoint(p)} at {fmtDepth(level)}
        <span className="opacity-70"> ({km < 0.1 ? "same position" : `${km.toFixed(1)} km away`}, {fmtDepth(Math.abs(level - asked.depth))} from the depth you entered)</span>
      </p>
      {level > p.deepest ? (
        <p className="mt-1">There is no water at this depth here. The deepest level with water is {fmtDepth(p.deepest)}.</p>
      ) : (
        <dl className="mt-1 flex flex-wrap gap-x-8 gap-y-1">
          {VALUES.map((v) => {
            const value = p.values[v.key]?.[at];
            return (
              <div key={v.key}>
                <dt className="text-xs opacity-60">{v.label}</dt>
                <dd className="font-semibold tabular-nums">
                  {!hasVariable(data, v.key) ? NOT_AVAILABLE : value == null ? "No value here" : `${value.toFixed(v.digits)} ${v.unit}`}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}

export default function PointSearch() {
  const data = useOcean((s) => s.data);
  const search = useOcean((s) => s.search);
  const asked = useOcean((s) => s.asked);
  const { status, message } = useOcean((s) => s.profile);
  const [form, setForm] = useState({ lat: "", lon: "", depth: "" });
  const [errors, setErrors] = useState({});
  const [searched, setSearched] = useState(false);    // the last request came from this form

  const change = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setSearched(false);
  };
  function submit(e) {
    e.preventDefault();
    const result = check(form, data);
    setErrors(result.errors);
    if (Object.keys(result.errors).length) return;
    setSearched(true);
    search(result.asked);
  }

  const busy = searched && status === "loading";
  const problem = searched && !busy && !asked && message;
  return (
    <form onSubmit={submit} noValidate className="border-b border-white/10 px-4 py-3" aria-label="Find data at a position">
      <div className="grid items-start gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <Box id="find-lat" label="Latitude (south is negative)" hint="-14.5" value={form.lat} onChange={change("lat")} error={errors.lat} />
        <Box id="find-lon" label="Longitude (west is negative)" hint="83" value={form.lon} onChange={change("lon")} error={errors.lon} />
        <Box id="find-depth" label="Depth (m)" hint="100" value={form.depth} onChange={change("depth")} error={errors.depth} />
        <button disabled={busy} className="rounded-lg bg-cyan-400 px-5 py-1.5 text-sm font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-50 sm:mt-[1.4rem]">
          {busy ? "Searching…" : "Find data"}
        </button>
      </div>
      {problem && <p role="alert" className="mt-3 text-sm text-rose-300">{message}</p>}
      {searched && asked && <Result asked={asked} />}
    </form>
  );
}
