import { useOcean } from "@/lib/store";
import { NOT_AVAILABLE, fmtDate, fmtLat, fmtLon } from "@/lib/format";

const SLOT = { temperature: "Temperature", salinity: "Salinity", currents: "Currents" };

// One line about the upload; the long file names open on request.
export default function FileInfo() {
  const { files, bounds: b, dates, datesDiffer } = useOcean((s) => s.data);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-1 text-sm">
      <span><span className="opacity-60">Date</span> <strong className="font-semibold">{dates.length ? fmtDate(dates[0]) : NOT_AVAILABLE}</strong>
        {dates.length > 1 && <span className="opacity-60"> (first of {dates.length})</span>}
      </span>
      <span><span className="opacity-60">Area</span> {fmtLat(b.south, 1)} to {fmtLat(b.north, 1)}, {fmtLon(b.west, 1)} to {fmtLon(b.east, 1)}</span>
      {datesDiffer && <span className="text-amber-700 dark:text-amber-300">The files have different dates</span>}
      <details className="relative ml-auto">
        <summary className="cursor-pointer rounded-lg px-2 py-1 opacity-80 hover:opacity-100">Source files ({files.length})</summary>
        <dl className="absolute right-0 z-30 mt-1 w-max max-w-[calc(100vw-2rem)] rounded-xl border border-slate-900/15 bg-white p-4 shadow-xl dark:border-cyan-300/20 dark:bg-slate-900">
          {files.map((f) => (
            <div key={f.slot} className="py-1">
              <dt className="text-xs opacity-60">{SLOT[f.slot]}</dt>
              <dd className="break-all">{f.name}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
