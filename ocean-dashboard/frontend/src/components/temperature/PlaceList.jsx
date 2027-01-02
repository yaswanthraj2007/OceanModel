import { distanceKm, fmtDepth, fmtPoint } from "@/lib/format";
import { temperatureAt, useTemperature } from "@/lib/temperature";

export default function PlaceList({ depths, theme }) {
  const { places, focus, depth, setFocus, remove } = useTemperature();
  return (
    <section className="panel flex min-h-0 flex-col px-4 py-4" aria-label="Places">
      <h2 className="text-lg font-semibold">Temperature at {fmtDepth(depth)}</h2>
      {places.length === 0 ? (
        <p className="pt-2 text-sm opacity-70">No places yet. Fill in the boxes above and choose “Add place”. The graphs then appear below.</p>
      ) : (
        <ul className="mt-3 grid gap-2 overflow-auto">
          {places.map((p) => {
            const t = temperatureAt(depths, p.temps, depth), km = distanceKm(p.asked, p);
            return (
              <li key={p.slot} className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${p.slot === focus ? "border-cyan-600 dark:border-cyan-300/70" : "border-slate-900/10 dark:border-white/10"}`}>
                <button onClick={() => setFocus(p.slot)} aria-pressed={p.slot === focus} className="flex min-w-0 flex-1 items-center gap-3 text-left" title="Show this place in detail">
                  <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: theme.series[p.slot] }} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{p.letter} · {fmtPoint(p)}</span>
                    <span className="block text-xs opacity-70">
                      {t == null ? `No water this deep. Deepest level: ${fmtDepth(p.deepest)}`
                        : km < 0.1 ? "Exactly where you asked" : `Nearest data, ${km.toFixed(1)} km from your position`}
                    </span>
                  </span>
                  <span className="shrink-0 text-lg font-semibold">{t == null ? "–" : `${t.toFixed(2)} °C`}</span>
                </button>
                <button onClick={() => remove(p.slot)} aria-label={`Remove place ${p.letter}`} className="grid size-7 shrink-0 place-items-center rounded-full opacity-60 hover:bg-slate-500/20 hover:opacity-100">✕</button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
