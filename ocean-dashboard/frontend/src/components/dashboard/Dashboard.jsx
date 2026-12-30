import SummaryCards from "@/components/dashboard/SummaryCards";
import PointPanel from "@/components/dashboard/PointPanel";
import LocatorMap from "@/components/dashboard/LocatorMap";
import OceanViewer from "@/components/ocean/OceanViewer";

export default function Dashboard() {
  return (
    <div className="space-y-4">
      <SummaryCards />
      <div className="grid gap-4 lg:grid-cols-4">
        <div className="min-w-0 lg:col-span-3"><OceanViewer /></div>
        <aside className="grid min-w-0 content-start gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <PointPanel />
          <LocatorMap />
        </aside>
      </div>
    </div>
  );
}
