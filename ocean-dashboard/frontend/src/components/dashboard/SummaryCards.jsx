import { useOcean } from "@/lib/store";
import { NOT_AVAILABLE, fmtDepth, fmtPoint } from "@/lib/format";

function Card({ title, scope, value, unit, note, loading, busy }) {
  return (
    <section className="panel min-w-0 px-4 py-2.5" aria-busy={loading || busy}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="shrink-0 text-xs opacity-60">{scope}</span>
      </div>
      {loading ? (
        <div className="mt-2 h-8 w-24 animate-pulse rounded-lg bg-current opacity-10" />
      ) : (
        <div className={`transition-opacity ${busy ? "opacity-50" : ""}`}>
          {value != null && (
            <p className="mt-0.5 text-2xl font-bold tabular-nums">{value} <span className="text-sm font-normal opacity-70">{unit}</span></p>
          )}
          <p className={value == null ? "mt-1 text-sm opacity-80" : "truncate text-xs opacity-70"} title={value == null ? undefined : note}>{note}</p>
        </div>
      )}
    </section>
  );
}

const depthParts = (m) => { const [value, unit] = fmtDepth(m).split(" "); return { value, unit }; };

export default function SummaryCards() {
  const data = useOcean((s) => s.data);
  const { status, value: p } = useOcean((s) => s.profile);
  const failed = !p && status !== "loading";
  const shared = { scope: "At point", loading: !p && status === "loading", busy: status === "loading" };

  const surface = p?.values.thetao?.[0];
  const surfaceTemp = failed ? { note: "Could not be loaded" }
    : !data.vars.thetao ? { note: NOT_AVAILABLE }
    : surface == null ? { note: "No value at this point" }
    : { value: surface.toFixed(1), unit: "°C", note: `At ${fmtDepth(data.depths[0])}, the shallowest level` };

  const fromProfile = (result, note) => failed ? { note: "Could not be loaded" }
    : result?.value == null ? { note: result?.reason }
    : { ...depthParts(result.value), note: note(result) };

  const fastest = data.maxSpeed;
  return (
    <div className="grid grid-cols-1 gap-3 min-[440px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
      <Card title="Surface temperature" {...shared} {...surfaceTemp} />
      <Card title="Mixed layer depth" {...shared}
        {...fromProfile(p?.mixedLayer, () => "Where it is 0.2 °C from the 10 m value")} />
      <Card title="Thermocline depth" {...shared}
        {...fromProfile(p?.thermocline, (t) => `Steepest change, between ${fmtDepth(t.top)} and ${fmtDepth(t.bottom)}`)} />
      <Card title="Max current speed" scope="Whole file"
        {...(fastest
          ? { value: fastest.value.toFixed(2), unit: "m/s", note: `At ${fmtDepth(fastest.depth)}, ${fmtPoint(fastest)}` }
          : { note: NOT_AVAILABLE })} />
      <Card title="Max depth" scope="Whole file" {...depthParts(data.maxDepth.value)} note="Deepest level with water" />
    </div>
  );
}
