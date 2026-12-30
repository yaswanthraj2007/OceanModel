import { useOcean } from "@/lib/store";
import { bandOf, fmtRange } from "@/lib/layers";
import { NOT_AVAILABLE, fmtDepth, fmtPoint } from "@/lib/format";

const ROWS = [
  { name: "Temperature", key: "thetao", unit: "°C", digits: 1, color: "#38bdf8", d: "M14 14.8V5a2 2 0 10-4 0v9.8a4 4 0 104 0z" },
  { name: "Salinity", key: "so", unit: "PSU", digits: 1, color: "#a78bfa", d: "M12 3s6 6.5 6 11a6 6 0 11-12 0c0-4.5 6-11 6-11z" },
  { name: "Current speed", key: "speed", unit: "m/s", digits: 2, color: "#34d399", d: "M3 8c3-3 5 3 9 0s6 3 9 0M3 16c3-3 5 3 9 0s6 3 9 0" },
];

function Icon({ d, color }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" className="shrink-0" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

// Small profile: the value runs left to right, depth runs down.
function MiniProfile({ values, depths, at, color, label }) {
  const w = 90, h = 72, p = 7;
  const wet = values.map((v, i) => [v, i]).filter(([v]) => v != null);
  if (wet.length < 2) return null;
  const nums = wet.map(([v]) => v), lo = Math.min(...nums), hi = Math.max(...nums);
  const bottom = depths[wet[wet.length - 1][1]];
  const px = (v) => p + ((v - lo) / (hi - lo || 1)) * (w - 2 * p);
  const py = (d) => p + Math.sqrt(d / bottom) * (h - 2 * p);    // squashed like the 3D model
  const line = wet.map(([v, i], n) => `${n ? "L" : "M"}${px(v).toFixed(1)},${py(depths[i]).toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={`${label} from the surface (top) to the seabed (bottom)`}
      className="shrink-0 rounded-lg bg-slate-500/10">
      {values[at] != null && <line x1="0" x2={w} y1={py(depths[at])} y2={py(depths[at])} stroke="currentColor" opacity=".3" />}
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      {values[at] != null && <circle cx={px(values[at])} cy={py(depths[at])} r="3.5" fill={color} stroke="#fff" strokeWidth="1.5" />}
    </svg>
  );
}

export default function PointPanel() {
  const data = useOcean((s) => s.data);
  const at = useOcean((s) => s.depthIndex);
  const { status, value: p, message } = useOcean((s) => s.profile);
  const retry = useOcean((s) => s.retry);
  const depth = data.depths[at], band = bandOf(depth);

  return (
    <section className="panel p-4" aria-busy={status === "loading"}>
      <h3 className="text-base font-semibold">Selected point</h3>
      {!p && status === "loading" && (
        <div className="mt-3 space-y-3" role="status" aria-label="Loading the selected point">
          {[1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-current opacity-10" />)}
        </div>
      )}
      {status === "error" && (
        <div role="alert" className="mt-2 text-sm">
          <p className="text-rose-600 dark:text-rose-300">This point could not be loaded. {message}</p>
          <button onClick={retry} className="mt-2 rounded-lg border border-current/30 px-3 py-1.5 text-sm hover:bg-current/10">Try again</button>
        </div>
      )}
      {p && (
        <div className={`transition-opacity ${status === "loading" ? "opacity-50" : ""}`}>
          <p className="text-sm tabular-nums">{fmtPoint(p)}</p>
          {status === "ready" && message && <p role="status" className="mt-1 text-xs text-amber-700 dark:text-amber-300">{message}</p>}
          <p className="mt-1 text-xs opacity-70">Values at {fmtDepth(depth)} · water down to {fmtDepth(p.deepest)}</p>
          {depth > p.deepest && <p className="mt-2 text-sm">This depth is below the seabed here.</p>}
          <div className="mt-3 space-y-3">
            {ROWS.map((r) => {
              const values = p.values[r.key], v = values?.[at];
              return (
                <div key={r.key} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs opacity-80"><Icon d={r.d} color={r.color} />{r.name}</div>
                    {values
                      ? <div className="text-xl font-bold tabular-nums">{v == null ? "–" : v.toFixed(r.digits)} <span className="text-sm font-normal opacity-70">{r.unit}</span></div>
                      : <div className="text-sm opacity-80">{NOT_AVAILABLE}</div>}
                  </div>
                  {values && <MiniProfile values={values} depths={data.depths} at={at} color={r.color} label={r.name} />}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="mt-3 border-t border-current/10 pt-3 text-xs">
        <p className="font-semibold">{band.name} <span className="font-normal opacity-70">({fmtRange(band)})</span></p>
        <p className="mt-1 opacity-80">{band.info}</p>
      </div>
    </section>
  );
}
