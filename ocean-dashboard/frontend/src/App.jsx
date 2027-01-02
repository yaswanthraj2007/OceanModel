import { useEffect, useState } from "react";
import GlassNav from "@/components/layout/GlassNav";
import UploadPanel from "@/components/dashboard/UploadPanel";
import Dashboard from "@/components/dashboard/Dashboard";
import FileInfo from "@/components/dashboard/FileInfo";
import MapView2D from "@/components/ocean/MapView2D";
import TemperaturePage from "@/components/temperature/TemperaturePage";
import { uploadAndBuild } from "@/lib/api";
import { hasVariable } from "@/lib/layers";
import { useOcean } from "@/lib/store";
import { useTemperature } from "@/lib/temperature";

// which variable each flat page shows
const VARIABLE = { temperature: "thetao", salinity: "so", current: "speed" };

function Logo() {
  return (
    <a href="/" className="flex items-center gap-3" aria-label="PELAGIOS home">
      <svg width="38" height="38" viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="22" fill="#0b2a4a" stroke="#22d3ee" strokeWidth="2" />
        <path d="M6 20c5-5 8 5 13 0s8 5 13 0 7 3 10 0" fill="none" stroke="#22d3ee" strokeWidth="3" strokeLinecap="round" />
        <path d="M6 28c5-5 8 5 13 0s8 5 13 0 7 3 10 0" fill="none" stroke="#5eead4" strokeWidth="3" strokeLinecap="round" />
        <path d="M10 36c5-4 8 4 13 0s8 4 13 0" fill="none" stroke="#e6f4f8" strokeWidth="2.5" strokeLinecap="round" opacity=".7" />
      </svg>
      <div className="leading-tight">
        <div className="text-lg font-extrabold tracking-[.22em]">PELAGIOS</div>
        <div className="hidden text-xs opacity-70 sm:block">Explore the ocean’s hidden layers</div>
      </div>
    </a>
  );
}

export default function App() {
  const [dark, setDark] = useState(true);
  const [tab, setTab] = useState("model");
  const { data, loadData, setVariable } = useOcean();
  const gone = useOcean((s) => s.profile.status === "gone");
  const [version, setVersion] = useState(0);       // changes on every new upload
  const [showUpload, setShowUpload] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  async function build(files) {
    setBusy(true); setError(""); setProgress(0);
    try {
      const result = await uploadAndBuild(files, setProgress);
      loadData(result);
      useTemperature.getState().reset();      // those places belong to the old file
      setVersion((v) => v + 1);
      setShowUpload(false);             // the model takes the place of the upload page
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function changeTab(id) {
    setTab(id);
    if (data && VARIABLE[id] && hasVariable(data, VARIABLE[id])) setVariable(VARIABLE[id]);
  }

  const uploading = showUpload || !data;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="app-header sticky top-0 z-50 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2">
        <Logo />
        <GlassNav active={tab} onChange={changeTab} dark={dark} onToggleTheme={() => setDark((d) => !d)} />
        <div className="flex justify-end lg:w-52">
          {!uploading && (
            <button
              onClick={() => setShowUpload(true)}
              className="flex items-center gap-2 rounded-full border border-cyan-400/40 bg-cyan-400/15 px-4 py-2 text-sm font-semibold text-cyan-700 backdrop-blur hover:bg-cyan-400/25 dark:text-cyan-200"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 16V4M6 10l6-6 6 6M4 20h16" />
              </svg>
              Upload new file
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[2000px] flex-1 flex-col gap-3 px-4 pb-4">
        {uploading ? (
          <div className="flex flex-1 flex-col justify-center text-center">
            <UploadPanel
              onSubmit={build}
              onCancel={data ? () => setShowUpload(false) : undefined}
              busy={busy}
              progress={progress}
              error={error}
            />
          </div>
        ) : (
          <>
            <FileInfo />
            {gone && (
              <div role="alert" className="panel flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span>The server no longer has this file, so new points cannot be loaded. This happens when the backend restarts.</span>
                <button onClick={() => setShowUpload(true)} className="rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400">Upload again</button>
              </div>
            )}
            {tab === "model" ? (
              <Dashboard key={version} />
            ) : tab === "temperature" && hasVariable(data, "thetao") ? (
              <TemperaturePage key={version} data={data} dark={dark} />
            ) : (
              <div className="dashboard-map">
                <MapView2D key={`${version}-${tab}`} data={data} variable={VARIABLE[tab]} />
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
