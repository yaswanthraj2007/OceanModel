import { useRef, useState } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { saveGraph } from "@/lib/download";
import { fmtDepth } from "@/lib/format";
import { nearestLevel, temperatureAt } from "@/lib/temperature";

// The frame around every graph: title, legend and download buttons.
// `legend` entries with a `toggle` can be clicked to hide or show a line.
export function ChartCard({ title, subtitle, legend = [], theme, filename, children }) {
  const box = useRef(null);
  const [error, setError] = useState("");
  async function save(type) {
    setError("");
    try {
      await saveGraph(box.current.querySelector("svg.recharts-surface"),
        { title, subtitle, legend: legend.filter((l) => !l.hidden), theme, type, filename });
    } catch {
      setError("The picture could not be saved. Please try again.");
    }
  }
  return (
    <figure className="panel m-0 flex min-w-0 flex-col px-4 py-4">
      <figcaption className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">{title}</h3>
          <p className="text-xs opacity-70">{subtitle}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          {["png", "jpg"].map((type) => (
            <button key={type} onClick={() => save(type)} aria-label={`Download “${title}” as ${type.toUpperCase()}`} className="small-button">{type.toUpperCase()}</button>
          ))}
        </div>
      </figcaption>
      {error && <p role="alert" className="pt-1 text-xs text-rose-700 dark:text-rose-300">{error}</p>}
      {legend.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {legend.map((l) => {
            const key = <><span className="h-0.5 w-4 rounded" style={{ background: l.color }} />{l.name}</>;
            return (
              <li key={l.name}>
                {l.toggle
                  ? <button onClick={l.toggle} aria-pressed={!l.hidden} title="Show or hide this line" className={`flex items-center gap-1.5 rounded py-0.5 hover:underline ${l.hidden ? "line-through opacity-40" : ""}`}>{key}</button>
                  : <span className="flex items-center gap-1.5 py-0.5">{key}</span>}
              </li>
            );
          })}
        </ul>
      )}
      <div ref={box} className="mt-2 h-80 w-full">{children}</div>
    </figure>
  );
}

const Tip = ({ theme, heading, rows }) => (
  <div className="rounded-lg border px-3 py-2 text-xs shadow-lg" style={{ background: theme.surface, color: theme.text, borderColor: theme.grid }}>
    <div className="mb-1" style={{ color: theme.muted }}>{heading}</div>
    {rows.map((r) => (
      <div key={r.name} className="flex items-center gap-2 py-0.5">
        <span className="h-0.5 w-3 rounded" style={{ background: r.color }} />
        <strong className="tabular-nums">{r.value}</strong>
        <span style={{ color: theme.muted }}>{r.name}</span>
      </div>
    ))}
  </div>
);

// Round steps of 1, 2 or 5 (or ten times that, and so on) that enclose all values.
function tidyTicks(values) {
  const min = Math.min(...values), max = Math.max(...values), rough = Math.max(max - min, 0.01) / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough);
  const first = Math.floor(min / step), last = Math.max(Math.ceil(max / step), first + 1);
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toFixed(6)));
}

function depthTicks(limit) {
  const step = limit <= 200 ? 50 : limit <= 1000 ? 200 : limit <= 2500 ? 500 : 1000;
  return Array.from({ length: Math.floor(limit / step) + 1 }, (_, i) => i * step);
}

// Depth runs down the page, as it does in the sea (the library does this by itself in a "vertical" layout). series: [{ key, name, color, values }], one value per depth level.
// marks: [{ depth, text }] are dashed lines at depths worth knowing.
export function DepthChart({ depths, series, depth, limit, onDepth, theme, label, format, marks = [], zero = false }) {
  // one level more than fits, so that the lines run to the edge instead of stopping short
  const levels = depths.slice(0, depths.findIndex((d) => d >= limit) + 1 || depths.length);
  const rows = levels.map((d, i) => ({ depth: d, ...Object.fromEntries(series.map((s) => [s.key, s.values[i]])) }));
  const values = series.flatMap((s) => s.values.slice(0, levels.length)).filter((v) => v != null);
  const across = tidyTicks(zero || !values.length ? [0, ...values] : values);
  const tick = { fill: theme.muted, fontSize: 12 };
  // Read the depth from the click itself: the graph's own "active" depth is out of date after a tap or a quick click.
  function choose(_state, event) {
    const grid = event.currentTarget.querySelector(".recharts-cartesian-grid")?.getBoundingClientRect();
    const share = grid && (event.clientY - grid.top) / grid.height;
    if (share >= 0 && share <= 1) onDepth(depths[nearestLevel(depths, share * limit)]);
  }
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={rows} layout="vertical" margin={{ top: 8, right: 16, bottom: 18, left: 8 }} style={{ cursor: "pointer" }}
        onClick={choose}>
        <CartesianGrid stroke={theme.grid} />
        <XAxis type="number" domain={[across[0], across[across.length - 1]]} ticks={across} interval="preserveStartEnd" tick={tick} stroke={theme.grid} tickLine={false}
          label={{ value: label, position: "insideBottom", offset: -10, fill: theme.muted, fontSize: 12 }} />
        <YAxis type="number" dataKey="depth" domain={[0, limit]} ticks={depthTicks(limit)} interval={0} allowDataOverflow tick={tick} stroke={theme.grid}
          tickLine={false} tickFormatter={(v) => v.toLocaleString("en")} width={56}
          label={{ value: "Depth (m)", angle: -90, position: "insideLeft", offset: 4, fill: theme.muted, fontSize: 12, style: { textAnchor: "middle" } }} />
        {zero && <ReferenceLine x={0} stroke={theme.muted} strokeWidth={1.5} strokeDasharray="6 4" />}
        {marks.filter((m) => m.depth <= limit).map((m) => (
          <ReferenceLine key={m.text} y={m.depth} stroke={theme.muted} strokeWidth={1.5} strokeDasharray="6 4"
            label={m.position && { value: m.text, position: m.position, fill: theme.text, fontSize: 12 }} />
        ))}
        <ReferenceLine y={depth} stroke={theme.text} strokeWidth={1} />
        <Tooltip isAnimationActive={false} cursor={{ stroke: theme.muted, strokeWidth: 1 }}
          content={({ active, payload, label: at }) => active && payload?.length ? (
            <Tip theme={theme} heading={`At ${fmtDepth(Number(at))}`}
              rows={series.map((s) => {
                const v = payload.find((p) => p.dataKey === s.key)?.value;
                return { name: s.name, color: s.color, value: v == null ? "No water" : format(v) };
              })} />
          ) : null} />
        {series.map((s) => (
          <Line key={s.key} dataKey={s.key} name={s.name} type="linear" stroke={s.color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
            dot={false} activeDot={{ r: 5, fill: s.color, stroke: theme.surface, strokeWidth: 2 }} isAnimationActive={false} />
        ))}
        {series.map((s) => {
          const v = temperatureAt(depths, s.values, depth);
          return v == null ? null : <ReferenceDot key={`${s.key}-dot`} x={v} y={depth} r={5} fill={s.color} stroke={theme.surface} strokeWidth={2} />;
        })}
      </LineChart>
    </ResponsiveContainer>
  );
}

// bars: [{ name, color, value }], where value is null when there is no water at the chosen depth
export function PlaceBars({ bars, theme }) {
  const across = tidyTicks([0, ...bars.map((b) => b.value)]);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={bars} layout="vertical" margin={{ top: 8, right: 64, bottom: 18, left: 8 }}>
        <CartesianGrid stroke={theme.grid} horizontal={false} />
        <XAxis type="number" domain={[across[0], across[across.length - 1]]} ticks={across} interval="preserveStartEnd" tick={{ fill: theme.muted, fontSize: 12 }} stroke={theme.grid} tickLine={false}
          label={{ value: "Temperature (°C)", position: "insideBottom", offset: -10, fill: theme.muted, fontSize: 12 }} />
        <YAxis type="category" dataKey="name" width={156} tick={{ fill: theme.text, fontSize: 12 }} stroke={theme.grid} tickLine={false} interval={0} />
        <ReferenceLine x={0} stroke={theme.muted} />
        <Tooltip isAnimationActive={false} cursor={{ fill: theme.grid, fillOpacity: 0.4 }}
          content={({ active, payload }) => active && payload?.length ? (
            <Tip theme={theme} heading="Temperature" rows={[{ ...payload[0].payload, value: payload[0].payload.text }]} />
          ) : null} />
        <Bar dataKey="value" maxBarSize={24} radius={[0, 4, 4, 0]} isAnimationActive={false}>
          {bars.map((b) => <Cell key={b.name} fill={b.color} />)}
          <LabelList dataKey="text" position="right" fill={theme.text} fontSize={12} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
