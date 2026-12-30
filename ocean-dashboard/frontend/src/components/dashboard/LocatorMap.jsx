import { useEffect, useRef } from "react";
import { useOcean } from "@/lib/store";
import { fmtLat, fmtLon } from "@/lib/format";

// Overview map. The coastline is the file's own land mask, so it needs no outside map data.
export default function LocatorMap() {
  const { seabed, lats, lons } = useOcean((s) => s.data);
  const point = useOcean((s) => s.point);
  const canvas = useRef(null);
  const south = lats[0], north = lats[lats.length - 1], west = lons[0], east = lons[lons.length - 1];

  useEffect(() => {
    const { nx, ny, land } = seabed;
    const c = canvas.current;
    c.width = nx; c.height = ny;
    const ctx = c.getContext("2d"), img = ctx.createImageData(nx, ny);
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const share = land[y * nx + x], o = ((ny - 1 - y) * nx + x) * 4;    // north at the top
        img.data[o] = 14 + (148 - 14) * share;
        img.data[o + 1] = 74 + (163 - 74) * share;
        img.data[o + 2] = 110 + (140 - 110) * share;
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [seabed]);

  const clamp = (v) => Math.min(100, Math.max(0, v));
  const left = point && clamp(((point.lon - west) / (east - west || 1)) * 100);
  const top = point && clamp(((north - point.lat) / (north - south || 1)) * 100);
  return (
    <section className="panel p-4">
      <h3 className="mb-2 text-base font-semibold">Where it is</h3>
      <div className="relative overflow-hidden rounded-lg" style={{ aspectRatio: `${seabed.nx} / ${seabed.ny}` }}>
        <canvas ref={canvas} role="img" aria-label="Map of the area covered by the file" className="absolute inset-0 h-full w-full" />
        {point && (
          <>
            <div className="absolute inset-y-0 w-px bg-white/50" style={{ left: `${left}%` }} />
            <div className="absolute inset-x-0 h-px bg-white/50" style={{ top: `${top}%` }} />
            <div className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-orange-500" style={{ left: `${left}%`, top: `${top}%` }} />
          </>
        )}
      </div>
      <div className="mt-1 flex justify-between text-xs opacity-70"><span>{fmtLon(west, 0)}</span><span>{fmtLon(east, 0)}</span></div>
      <p className="mt-1 text-xs opacity-70">{fmtLat(south, 0)} (bottom) to {fmtLat(north, 0)} (top). Coastline from the file.</p>
    </section>
  );
}
