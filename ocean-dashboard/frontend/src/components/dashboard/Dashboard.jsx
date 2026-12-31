import SummaryCards from "@/components/dashboard/SummaryCards";
import PointPanel from "@/components/dashboard/PointPanel";
import LocatorMap from "@/components/dashboard/LocatorMap";
import OceanViewer from "@/components/ocean/OceanViewer";

export default function Dashboard() {
  return (
    <div className="dashboard">
      <div className="min-w-0 lg:col-span-2"><SummaryCards /></div>
      <div className="min-h-0 min-w-0"><OceanViewer /></div>
      <aside className="panel min-h-0 min-w-0 divide-y divide-current/10 overflow-y-auto">
        <PointPanel />
        <LocatorMap />
      </aside>
    </div>
  );
}
