import { useState } from "react";
import { FileUpload } from "@/components/ui/file-upload";

const SLOTS = [
  { key: "temperature", title: "Temperature data" },
  { key: "salinity", title: "Salinity data" },
  { key: "currents", title: "Current flow data" },
];

export default function UploadPanel({ onSubmit, onCancel, busy, progress, error }) {
  const [files, setFiles] = useState({});
  const [localError, setLocalError] = useState("");

  const pick = (key) => (list) => {
    const f = list?.[0];
    if (!f) return;
    if (!/\.nc$/i.test(f.name)) {
      setLocalError(`${f.name} is not a NetCDF (.nc) file.`);
      return;
    }
    setLocalError("");
    setFiles((p) => ({ ...p, [key]: f }));
  };
  const ready = SLOTS.every((s) => files[s.key]);

  return (
    <section className="mx-auto flex h-full max-w-6xl flex-col justify-center gap-4 overflow-y-auto">
      <div>
        <h2 className="text-2xl font-bold">Upload your ocean data</h2>
        <p className="text-sm opacity-70">Add the temperature, salinity and current files (NetCDF, .nc). The 3D ocean appears here when they are processed.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {SLOTS.map((s) => (
          <div key={s.key} className="rounded-2xl border border-slate-900/10 bg-white/5 p-4 backdrop-blur-md dark:border-white/10">
            <h3 className="mb-3 text-sm font-semibold tracking-wide text-cyan-600 dark:text-cyan-300">{s.title}</h3>
            <FileUpload onChange={pick(s.key)} />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          disabled={!ready || busy}
          onClick={() => onSubmit(files)}
          className="rounded-xl bg-gradient-to-br from-cyan-400 to-teal-300 px-6 py-2.5 font-semibold text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Working…" : "Load & Visualize"}
        </button>
        {onCancel && !busy && (
          <button onClick={onCancel} className="rounded-xl border border-white/20 px-5 py-2.5 text-sm hover:bg-white/10">
            Back to the model
          </button>
        )}
        {busy && (
          <div className="flex min-w-48 flex-1 items-center gap-3 text-sm">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-cyan-400 transition-all" style={{ width: `${progress}%` }} />
            </div>
            <span>{progress < 100 ? `Uploading ${progress}%` : "Processing on server…"}</span>
          </div>
        )}
        {(localError || error) && <p role="alert" className="text-sm text-rose-400">{localError || error}</p>}
      </div>
    </section>
  );
}