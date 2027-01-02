import { useEffect, useMemo, useRef, useState } from "react";
import { LABEL, colorAt, gradientCss, layerValues, rangeOf } from "@/lib/colormaps";
import { cellValue, hasVariable } from "@/lib/layers";
import { NOT_AVAILABLE } from "@/lib/format";
import { useOcean } from "@/lib/store";

// Give `layer` to control the depth from outside; the map then has no slider of its own.
// markers: [{ lat, lon, letter, color }]
export default function MapView2D({ data, variable, layer, markers }) {
  if (hasVariable(data, variable)) return <FlatMap data={data} variable={variable} fixedLayer={layer} markers={markers} />;
  return (
    <div className="panel grid h-full place-items-center p-6 text-center">
      <p>{LABEL[variable][0]}: {NOT_AVAILABLE}</p>
    </div>
  );
}

function FlatMap({ data, variable, fixedLayer, markers = [] }) {
  const { nx, ny, depths, lats, lons } = data;
  const shared = useOcean((s) => s.depthIndex), layer = fixedLayer ?? shared, setLayer = useOcean((s) => s.setDepthIndex);
  const [hover, setHover] = useState(null);
  const canvas = useRef(null);
  const range = useMemo(() => rangeOf(data, variable), [data, variable]);
  const [name, unit] = LABEL[variable];

  // heat map: one pixel per grid cell, north at the top
  useEffect(() => {
    const c = canvas.current;
    c.width = nx; c.height = ny;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(nx, ny);
    const vals = layerValues(data, variable, layer);
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const v = vals[y * nx + x], o = ((ny - 1 - y) * nx + x) * 4;
        const rgb = v == null ? [8, 16, 30] : colorAt(variable, (v - range[0]) / (range[1] - range[0] || 1));
        img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2]; img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [data, variable, layer, range]);

  // current arrows (only on the Current Flow page)
  const arrows = useMemo(() => {
    if (variable !== "speed") return [];
    const u = data.vars.uo.layers[layer], v = data.vars.vo.layers[layer];
    const step = 5, max = range[1] || 1, out = [];
    for (let y = step / 2; y < ny; y += step) {
      for (let x = step / 2; x < nx; x += step) {
        const k = Math.floor(y) * nx + Math.floor(x);
        if (u[k] == null || v[k] == null) continue;
        const len = (Math.hypot(u[k], v[k]) / max) * step * 1.4, a = Math.atan2(v[k], u[k]);
        out.push({ x, y: ny - 1 - y, dx: Math.cos(a) * len, dy: -Math.sin(a) * len });
      }
    }
    return out;
  }, [data, variable, layer, range]);

  function onMove(e) {
    const r = e.currentTarget.getBoundingClientRect();
    const s = Math.min(r.width / nx, r.height / ny);
    const ox = (r.width - nx * s) / 2, oy = (r.height - ny * s) / 2;
    const x = Math.floor((e.clientX - r.left - ox) / s);
    const row = Math.floor((e.clientY - r.top - oy) / s);
    if (x < 0 || x >= nx || row < 0 || row >= ny) return setHover(null);
    setHover({ x, y: ny - 1 - row, v: cellValue(data, variable, layer, (ny - 1 - row) * nx + x) });
  }

  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#050A14] text-white">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 pt-4">
        <h2 className="text-lg font-semibold">{name} at {depths[layer].toFixed(1)} m{fixedLayer != null && <span className="text-sm font-normal opacity-70"> (nearest data level)</span>}</h2>
        <div className="w-56">
          <div className="h-2 rounded" style={{ background: gradientCss(variable) }} />
          <div className="mt-1 flex justify-between text-xs opacity-80">
            <span>{range[0].toFixed(1)} {unit}</span><span>{range[1].toFixed(1)} {unit}</span>
          </div>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 p-4" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <canvas ref={canvas} className="absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)] rounded-lg object-contain" />
        {arrows.length > 0 && (
          <svg viewBox={`0 0 ${nx} ${ny}`} className="pointer-events-none absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)]">
            {arrows.map((a, i) => (
              <g key={i} stroke="#ecfeff" strokeWidth="0.25" strokeLinecap="round">
                <line x1={a.x} y1={a.y} x2={a.x + a.dx} y2={a.y + a.dy} />
                <circle cx={a.x + a.dx} cy={a.y + a.dy} r="0.4" fill="#ecfeff" stroke="none" />
              </g>
            ))}
          </svg>
        )}
        {markers.length > 0 && (
          <svg viewBox={`0 0 ${nx} ${ny}`} className="pointer-events-none absolute inset-4 h-[calc(100%-2rem)] w-[calc(100%-2rem)]">
            {markers.map((m) => {
              const x = ((m.lon - lons[0]) / (lons[nx - 1] - lons[0])) * (nx - 1) + 0.5;
              const y = ny - 0.5 - ((m.lat - lats[0]) / (lats[ny - 1] - lats[0])) * (ny - 1);
              const r = ny / 32;
              return (
                <g key={m.letter}>
                  <circle cx={x} cy={y} r={r} fill="#050A14" stroke={m.color} strokeWidth={r / 3} />
                  <text x={x} y={y} dy=".35em" textAnchor="middle" fontSize={r * 1.3} fontWeight="700" fill="#fff">{m.letter}</text>
                </g>
              );
            })}
          </svg>
        )}
        {hover && (
          <div className="pointer-events-none absolute right-6 top-6 rounded-xl bg-slate-950/80 px-3 py-2 text-sm backdrop-blur">
            {hover.v == null ? "No water here" : `${hover.v.toFixed(2)} ${unit}`}
          </div>
        )}
      </div>

      {fixedLayer == null && <label className="flex items-center gap-4 border-t border-white/10 px-5 py-3 text-sm">
        <span className="w-32 shrink-0">Depth: {depths[layer].toFixed(1)} m</span>
        <input type="range" min="0" max={depths.length - 1} value={layer}
          onChange={(e) => setLayer(+e.target.value)} className="w-full accent-cyan-400" />
      </label>}
    </div>
  );
}