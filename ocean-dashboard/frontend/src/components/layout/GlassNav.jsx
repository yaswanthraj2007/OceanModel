import { useEffect, useLayoutEffect, useRef } from "react";
import "./GlassNav.css";

const svg = (d) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
       strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);

export const ITEMS = [
  { id: "model", label: "3D Model", icon: svg("M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM12 12l8-4.5M12 12v9M12 12L4 7.5") },
  { id: "temperature", label: "Temperature", icon: svg("M14 14.8V5a2 2 0 10-4 0v9.8a4 4 0 104 0z") },
  { id: "salinity", label: "Salinity", icon: svg("M12 3s6 6.5 6 11a6 6 0 11-12 0c0-4.5 6-11 6-11z") },
  { id: "current", label: "Current Flow", icon: svg("M3 8c3-3 5 3 9 0s6 3 9 0M3 16c3-3 5 3 9 0s6 3 9 0") },
];

export default function GlassNav({ active, onChange, dark, onToggleTheme }) {
  const barRef = useRef(null);
  const blobRef = useRef(null);
  const keys = useRef({});
  const prev = useRef(null);

  // Slide the blob: stretch across both keys, squash, overshoot, settle.
  useLayoutEffect(() => {
    const btn = keys.current[active];
    const blob = blobRef.current;
    if (!btn || !blob) return;
    const to = { x: btn.offsetLeft, w: btn.offsetWidth };
    const from = prev.current;
    prev.current = to;
    blob.style.left = to.x + "px";
    blob.style.width = to.w + "px";
    if (!from) return;
    const dir = Math.sign(to.x - from.x) || 1;
    const lo = Math.min(from.x, to.x);
    const hi = Math.max(from.x + from.w, to.x + to.w);
    blob.animate(
      [
        { left: from.x + "px", width: from.w + "px", transform: "scaleY(1)", offset: 0 },
        { left: lo + "px", width: hi - lo + "px", transform: "scaleY(.8)", offset: 0.4 },
        { left: to.x + dir * 10 + "px", width: to.w + "px", transform: "scaleY(1.06)", offset: 0.75 },
        { left: to.x + "px", width: to.w + "px", transform: "scaleY(1)", offset: 1 },
      ],
      { duration: 650, easing: "cubic-bezier(.3,.7,.3,1)" }
    );
  }, [active]);

  // Keep the blob aligned when the window is resized.
  useEffect(() => {
    const fix = () => {
      const btn = keys.current[active];
      if (!btn || !blobRef.current) return;
      blobRef.current.style.left = btn.offsetLeft + "px";
      blobRef.current.style.width = btn.offsetWidth + "px";
      prev.current = { x: btn.offsetLeft, w: btn.offsetWidth };
    };
    window.addEventListener("resize", fix);
    return () => window.removeEventListener("resize", fix);
  }, [active]);

  const tilt = (e) => {
    const r = barRef.current.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    barRef.current.style.setProperty("--ry", `${px * 14}deg`);
    barRef.current.style.setProperty("--rx", `${-py * 18}deg`);
  };
  const reset = () => {
    barRef.current.style.setProperty("--ry", "0deg");
    barRef.current.style.setProperty("--rx", "0deg");
  };

  return (
    <div className="glass-nav-wrap" onMouseMove={tilt} onMouseLeave={reset}>
      <nav className="glass-nav" ref={barRef} aria-label="Views">
        <div className="glass-blob" ref={blobRef} />
        {ITEMS.map((it) => (
          <button
            key={it.id}
            ref={(el) => (keys.current[it.id] = el)}
            className={"nav-key" + (active === it.id ? " is-active" : "")}
            aria-current={active === it.id ? "page" : undefined}
            onClick={() => onChange(it.id)}
          >
            {it.icon}
            <span>{it.label}</span>
          </button>
        ))}
        <button className="nav-key theme-key" onClick={onToggleTheme}
                aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}>
          {dark
            ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
            : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" /></svg>}
        </button>
      </nav>
    </div>
  );
}