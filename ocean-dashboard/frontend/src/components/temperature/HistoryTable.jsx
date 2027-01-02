import { useCallback, useEffect, useState } from "react";
import { fetchHistory, fetchHistoryFile, saveComparison } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import { fmtDepth } from "@/lib/format";
import { useTemperature } from "@/lib/temperature";

const when = (iso) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function HistoryTable({ dataId }) {
  const { places, depth } = useTemperature();
  const [found, setFound] = useState(null);       // { total, rows }
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(true);

  // every action ends the same way: show its problem, or nothing
  const run = useCallback(async (work) => {
    setBusy(true); setError(""); setNote("");
    try {
      await work();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, []);
  const load = useCallback(async () => setFound(await fetchHistory()), []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from the server when the page opens
  useEffect(() => { run(load); }, [run, load]);

  const save = () => run(async () => {
    await saveComparison(dataId, depth, places);
    await load();
    setNote(`Saved ${places.length} ${places.length === 1 ? "place" : "places"} at ${fmtDepth(depth)}.`);
  });
  const download = (type) => run(async () => saveBlob(await fetchHistoryFile(type), `temperature-history.${type}`));
  const empty = !found?.rows.length;

  return (
    <section className="panel px-5 py-4" aria-label="History of comparisons">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">History of comparisons</h2>
          <p className="text-sm opacity-70">Saves the temperature of every place in your list at the chosen depth.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={save} disabled={busy || !places.length} className="rounded-lg bg-cyan-500 px-4 py-1.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50">Save comparison</button>
          <button onClick={() => download("csv")} disabled={busy || empty} className="small-button">Download CSV</button>
          <button onClick={() => download("xlsx")} disabled={busy || empty} className="small-button">Download Excel</button>
        </div>
      </div>
      <p role="status" className="text-sm text-emerald-700 empty:hidden dark:text-emerald-300">{note}</p>
      {error && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/50 px-4 py-2 text-sm">
          <span className="min-w-0 flex-1">{error}</span>
          <button onClick={() => run(load)} className="small-button">Try again</button>
        </div>
      )}
      {empty ? !error && !busy && <p className="pt-3 text-sm opacity-70">Nothing saved yet.</p> : (
        <div className="mt-3 max-h-96 overflow-auto">
          <table className="data-table">
            <thead><tr><th>S.No</th><th>Date</th><th>Coordinates</th><th>Depth</th><th>Temperature</th><th>Data date</th></tr></thead>
            <tbody>
              {found.rows.map((r) => (
                <tr key={r.sno}>
                  <td>{r.sno}</td><td>{when(r.date)}</td><td>{r.coordinates}</td><td>{fmtDepth(r.depth)}</td>
                  <td className="font-semibold">{r.temperature == null ? "No water" : `${r.temperature.toFixed(2)} °C`}</td><td>{r.dataDate}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {found.total > found.rows.length && <p className="pt-2 text-xs opacity-70">Showing the newest {found.rows.length} of {found.total} rows. The downloads hold all of them.</p>}
        </div>
      )}
    </section>
  );
}
