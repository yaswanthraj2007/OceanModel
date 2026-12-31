import { useEffect, useRef, useState } from "react";
import PointSearch from "@/components/ocean/PointSearch";
import { createOceanScene } from "@/lib/oceanScene";
import { BANDS, bandOf, fmtRange, firstLayerIn, hasVariable } from "@/lib/layers";
import { NOT_AVAILABLE, fmtDepth } from "@/lib/format";
import { useOcean } from "@/lib/store";

const METRICS = [
  { key: "thetao", label: "Temp", unit: "°C" },
  { key: "so", label: "Salinity", unit: "PSU" },
  { key: "speed", label: "Current", unit: "m/s" },
];

export default function OceanViewer() {
  const { data, variable, depthIndex: layer, point, setVariable, setDepthIndex, selectPoint } = useOcean();
  const stage = useRef(null);
  const box = useRef(null);
  const engine = useRef(null);
  const [az, setAz] = useState(0);
  const [hint, setHint] = useState(false);
  const [failed, setFailed] = useState("");
  const [open, setOpen] = useState(() => window.innerWidth >= 1280);    // the Layers list

  useEffect(() => {
    let timer;
    const s = useOcean.getState();
    let e;
    try {
      e = createOceanScene(box.current, data, {
        variable: s.variable, layer: s.depthIndex, point: s.point,
        onPoint: selectPoint, onAzimuth: setAz,
        onBlockedZoom: () => { setHint(true); clearTimeout(timer); timer = setTimeout(() => setHint(false), 1500); },
      });
    } catch (err) {
      setFailed(err.message);
      return;
    }
    engine.current = e;
    return () => { clearTimeout(timer); e.dispose(); engine.current = null; };
  }, [data, selectPoint]);
  useEffect(() => { engine.current?.setVariable(variable); }, [variable]);
  useEffect(() => { engine.current?.setLayer(layer); }, [layer]);
  useEffect(() => { engine.current?.setPoint(point); }, [point]);

  const maxDepth = data.depths[data.depths.length - 1];
  const band = bandOf(data.depths[layer]);
  const glass = "border border-cyan-300/20 bg-slate-950/70 backdrop-blur-md";
  const button = `${glass} rounded-xl px-3 py-2 text-xs hover:bg-slate-800/80`;

  return (
    <div ref={stage} className="ocean-stage relative flex flex-col overflow-hidden lg:h-full rounded-2xl border border-white/10 bg-[radial-gradient(ellipse_at_50%_0%,#0b2a4a_0%,#050A14_70%)] text-white">
      <PointSearch />
      <div className="ocean-canvas relative h-[60vh] min-h-[380px] flex-1 lg:h-auto lg:min-h-0">
        <div ref={box} className="absolute inset-0" />
        {failed && (
          <p role="alert" className="absolute inset-0 grid place-items-center p-6 text-center">
            The 3D model could not be started in this browser. {failed}
          </p>
        )}
        <div className={`pointer-events-none absolute inset-x-0 top-1/2 z-10 text-center transition-opacity ${hint ? "opacity-100" : "opacity-0"}`} aria-hidden="true">
          <span className={`${glass} rounded-xl px-4 py-2 text-sm`}>Hold Ctrl and scroll to zoom</span>
        </div>

        {/* Depth layers: small, in the empty corner above the model, and it can be folded away */}
        <div className={`absolute left-3 top-16 z-10 w-48 rounded-2xl sm:top-3 p-2 ${glass}`}>
          <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="layer-list"
            className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-sm font-semibold hover:bg-white/5">
            Layers <span className="text-xs font-normal opacity-70">{open ? "Hide" : fmtDepth(data.depths[layer])}</span>
          </button>
          {open && (
            <div id="layer-list" className="mt-1">
              {BANDS.filter((b) => b.from < maxDepth).map((b) => (
                <button key={b.id} onClick={() => setDepthIndex(firstLayerIn(data, b))} aria-pressed={b.id === band.id}
                  title={`${b.name}, ${fmtRange(b)}. A standard depth zone, not calculated from the file.`}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs ${b.id === band.id ? "bg-cyan-400/15 ring-1 ring-cyan-300/50" : "hover:bg-white/5"}`}>
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: b.color, boxShadow: `0 0 8px ${b.color}` }} />
                  {b.name.replace(" Layer", "")}
                  <span className="ml-auto tabular-nums opacity-60">{fmtRange(b).replace(/,000/g, "k")}</span>
                </button>
              ))}
              <label className="mt-1.5 block px-2 text-xs">
                Depth: {fmtDepth(data.depths[layer])}
                <input type="range" min="0" max={data.depths.length - 1} value={layer}
                  onChange={(e) => setDepthIndex(+e.target.value)} className="block w-full accent-cyan-400" />
              </label>
            </div>
          )}
        </div>
        <p className="pointer-events-none absolute bottom-3 left-3 hidden max-w-64 rounded-xl bg-slate-950/50 px-3 py-2 text-xs text-white/75 sm:block">
          Click the glowing layer to choose a point. Mountains, forests, ship and waves are illustrations, not data.
        </p>

        <div className="absolute right-3 top-3 flex flex-wrap items-center justify-end gap-2">
          <svg width="44" height="44" viewBox="0 0 48 48" role="img" aria-label="Compass">
            <circle cx="24" cy="24" r="22" fill="rgba(2,8,20,.7)" stroke="rgba(255,255,255,.25)" />
            <g transform={`rotate(${(az * 180) / Math.PI} 24 24)`}>
              <text x="24" y="11" textAnchor="middle" fontSize="8" fontWeight="700" fill="#e6f4f8">N</text>
              <polygon points="24,14 28.5,31 24,27.5 19.5,31" fill="#e6f4f8" />
            </g>
          </svg>
          <button onClick={() => engine.current?.zoom(0.8)} className={button} aria-label="Zoom in">+</button>
          <button onClick={() => engine.current?.zoom(1.25)} className={button} aria-label="Zoom out">−</button>
          <button onClick={() => engine.current?.resetView()} className={button}>Reset</button>
          <button onClick={() => stage.current?.requestFullscreen?.()} className={button}>Full screen</button>
        </div>

        <div className={`absolute bottom-3 right-3 flex rounded-2xl p-1 ${glass}`} role="group" aria-label="Variable shown on the glowing layer">
          {METRICS.map((m) => {
            const there = hasVariable(data, m.key);
            return (
              <button key={m.key} onClick={() => setVariable(m.key)} disabled={!there} aria-pressed={variable === m.key}
                title={there ? undefined : NOT_AVAILABLE}
                className={`rounded-xl px-3 py-1.5 text-sm sm:px-4 disabled:cursor-not-allowed disabled:opacity-30 ${variable === m.key ? "bg-cyan-400/20 ring-1 ring-cyan-300/60" : "opacity-70 hover:opacity-100"}`}>
                <div className="font-semibold">{m.label}</div>
                <div className="text-xs opacity-70">({m.unit})</div>
              </button>
            );
          })}
        </div>
      </div>

    </div>
  );
}
