import MapView2D from "@/components/ocean/MapView2D";
import { fmtDepth } from "@/lib/format";
import { RANGES, chartTheme, nearestLevel, temperatureAt, useTemperature } from "@/lib/temperature";
import { ChartCard, DepthChart, PlaceBars } from "./Charts";
import HistoryTable from "./HistoryTable";
import PlaceForm from "./PlaceForm";
import PlaceList from "./PlaceList";

const celsius = (v) => `${v.toFixed(2)} °C`;
const change = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)} °C`;

export default function TemperaturePage({ data, dark }) {
  const { depths } = data;
  const { places, focus, depth, range, setDepth, setRange, toggle } = useTemperature();
  const theme = chartTheme(dark);
  const level = nearestLevel(depths, depth);

  const all = places.map((p) => ({ key: `p${p.slot}`, slot: p.slot, name: p.name, color: theme.series[p.slot], values: p.temps, hidden: p.hidden }));
  const chosen = places.find((p) => p.slot === focus);
  // "Full depth" ends at the seabed of the deepest place, rounded up to a tidy number
  const limit = range === Infinity ? Math.max(depth, Math.ceil(Math.max(...places.map((p) => p.deepest)) / 500) * 500) : range;
  const shared = { depths, depth, limit, onDepth: setDepth, theme };

  const others = chosen ? all.filter((s) => s.slot !== focus).map((s) => ({
    ...s, values: s.values.map((t, i) => (t == null || chosen.temps[i] == null ? null : t - chosen.temps[i])),
  })) : [];

  // the upper label sits above its line and the lower one below, so they never meet; near the surface there is no room above
  const marks = chosen ? [["Mixed layer depth", chosen.mixedLayer.value], ["Steepest change", chosen.thermocline.value]]
    .filter(([, d]) => d != null).sort((a, b) => a[1] - b[1])
    .map(([name, d], i, { length }) => ({
      depth: d, text: `${name}: ${fmtDepth(d)}`, position: i === length - 1 ? "insideTopLeft" : d / limit > 0.08 ? "insideBottomLeft" : null,
    })) : [];

  return (
    <div className="flex flex-col gap-3">
      <PlaceForm data={data} />

      <div className="panel flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-3 text-sm">
        <label className="flex min-w-64 flex-1 items-center gap-4">
          <span className="w-32 shrink-0">Depth: <strong>{fmtDepth(depth)}</strong></span>
          <input type="range" min="0" max={depths.length - 1} value={level} onChange={(e) => setDepth(depths[+e.target.value])}
            aria-valuetext={fmtDepth(depth)} className="w-full accent-cyan-500" />
        </label>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="How deep the graphs reach">
          <span className="opacity-70">Graphs show</span>
          {RANGES.map((r) => (
            <button key={r} onClick={() => setRange(r)} aria-pressed={r === range} disabled={r < depth} className="small-button">
              {r === Infinity ? "Full depth" : `Top ${r.toLocaleString("en")} m`}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 lg:h-[26rem] lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <PlaceList depths={depths} theme={theme} />
        <div className="h-96 min-w-0 lg:h-full">
          <MapView2D data={data} variable="thetao" layer={level}
            markers={places.map((p) => ({ lat: p.lat, lon: p.lon, letter: p.letter, color: theme.series[p.slot] }))} />
        </div>
      </div>

      {chosen && (
        <>
          <p className="px-1 text-sm opacity-70">Point at a graph to read its values. Click a depth graph to choose that depth, and click a name in the comparison to hide its line.</p>
          <div className="grid gap-3 lg:grid-cols-2">
            <ChartCard title={`Place ${chosen.name}`} subtitle={["Solid line: chosen depth", ...marks.map((m) => m.text)].join(" · ")} theme={theme} filename={`temperature-place-${chosen.letter}`}>
              <DepthChart {...shared} series={all.filter((s) => s.slot === focus)} label="Temperature (°C)" format={celsius} marks={marks} />
            </ChartCard>
            <ChartCard title="Comparison by depth" subtitle="Temperature of every place from the surface down" theme={theme} filename="temperature-comparison"
              legend={all.map((s) => ({ name: s.name, color: s.color, hidden: s.hidden, toggle: () => toggle(s.slot) }))}>
              <DepthChart {...shared} series={all.filter((s) => !s.hidden)} label="Temperature (°C)" format={celsius} />
            </ChartCard>
            <ChartCard title={`Temperature at ${fmtDepth(depth)}`} subtitle="Every place at the chosen depth" theme={theme} filename={`temperature-at-${Math.round(depth)}m`}>
              <PlaceBars theme={theme} bars={all.map((s) => {
                const value = temperatureAt(depths, s.values, depth);
                return { name: s.name, color: s.color, value: value ?? 0, text: value == null ? "No water" : celsius(value) };
              })} />
            </ChartCard>
            {others.length ? (
              <ChartCard title={`Difference from place ${chosen.letter}`} subtitle={`Right of zero is warmer than ${chosen.name}, left is colder`} theme={theme} filename={`temperature-difference-from-${chosen.letter}`}
                legend={others.map((s) => ({ name: s.name, color: s.color }))}>
                <DepthChart {...shared} series={others} label="Difference (°C)" format={change} zero />
              </ChartCard>
            ) : (
              <div className="panel grid min-h-40 place-items-center p-6 text-center text-sm opacity-70">Add a second place to see how much warmer or colder it is at every depth.</div>
            )}
          </div>

          <details className="panel px-5 py-3">
            <summary className="cursor-pointer text-sm font-semibold">Show all values as a table</summary>
            <div className="mt-3 max-h-96 overflow-auto">
              <table className="data-table">
                <thead><tr><th>Depth</th>{all.map((s) => <th key={s.key}>{s.name}</th>)}</tr></thead>
                <tbody>
                  {depths.map((d, i) => d <= limit && (
                    <tr key={d}><td>{fmtDepth(d)}</td>{all.map((s) => <td key={s.key}>{s.values[i] == null ? "No water" : celsius(s.values[i])}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}

      <HistoryTable dataId={data.id} />
    </div>
  );
}
