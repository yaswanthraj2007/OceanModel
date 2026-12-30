import { useOcean } from "@/lib/store";
import { NOT_AVAILABLE, fmtDate, fmtLat, fmtLon } from "@/lib/format";

const SLOT = { temperature: "Temperature", salinity: "Salinity", currents: "Currents" };

function Item({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs opacity-60">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

export default function FileInfo() {
  const { files, bounds: b, dates, datesDiffer } = useOcean((s) => s.data);
  return (
    <dl className="panel grid gap-x-8 gap-y-3 px-5 py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1fr)]">
      <Item label={files.length === 1 ? "File" : "Files"}>
        {files.map((f) => (
          <div key={f.slot} className="truncate" title={f.name}><span className="opacity-60">{SLOT[f.slot]}:</span> {f.name}</div>
        ))}
      </Item>
      <Item label="Location">
        {fmtLat(b.south, 1)} to {fmtLat(b.north, 1)}<br />{fmtLon(b.west, 1)} to {fmtLon(b.east, 1)}
      </Item>
      <Item label="Data date">
        {dates.length ? fmtDate(dates[0]) : NOT_AVAILABLE}
        {dates.length > 1 && <div className="text-xs opacity-60">First of {dates.length} dates in the file</div>}
        {datesDiffer && <div className="text-xs text-amber-600 dark:text-amber-300">The three files have different dates</div>}
      </Item>
    </dl>
  );
}
