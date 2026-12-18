import {
  AlertTriangle,
  Cable,
  CalendarCheck,
  Gauge,
  ClipboardList,
  LayoutDashboard,
  Map as MapIcon,
  Package,
  Waypoints,
} from "lucide-react";

export type View = "overview" | "map" | "cores" | "install" | "pretest" | "faults" | "materials" | "report";

export const ITEMS: { id: View; label: string; short: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", short: "Home", icon: LayoutDashboard },
  { id: "map", label: "Network map", short: "Map", icon: MapIcon },
  { id: "cores", label: "Cores", short: "Cores", icon: ClipboardList },
  { id: "install", label: "Installation", short: "Install", icon: Cable },
  { id: "pretest", label: "Pretest", short: "Pretest", icon: Gauge },
  { id: "faults", label: "Faults", short: "Faults", icon: AlertTriangle },
  { id: "materials", label: "Materials", short: "BOM", icon: Package },
  { id: "report", label: "Daily report", short: "Report", icon: CalendarCheck },
];

/** Phone: the same menu as a bar at the bottom of the screen. */
export function BottomNav({ view, onChange, faults = 0 }: { view: View; onChange: (view: View) => void; faults?: number }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-8 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      {ITEMS.map(({ id, short, icon: Icon }) => {
        const active = view === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            className={`relative flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium ${active ? "text-blue-600" : "text-slate-500"}`}
          >
            <Icon className="h-5 w-5" />
            {short}
            {id === "faults" && faults > 0 && (
              <span className="absolute right-[16%] top-1 min-w-4 rounded-full bg-red-600 px-1 text-[10px] font-bold leading-4 text-white">
                {faults}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

interface SidebarProps {
  view: View;
  onChange: (view: View) => void;
  openedCount: number;
  buildingCount: number;
  faults?: number;
}

export default function Sidebar({ view, onChange, openedCount, buildingCount, faults = 0 }: SidebarProps) {
  const pct = buildingCount ? Math.round((100 * openedCount) / buildingCount) : 0;
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
      <div className="flex items-center gap-3 px-5 pt-5 pb-6">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 shadow-md shadow-blue-600/25">
          <Waypoints className="h-5 w-5 text-white" />
        </div>
        <div>
          <p className="text-sm font-bold leading-tight tracking-tight text-slate-900">FTTH CAD</p>
          <p className="text-xs text-slate-500">Field Intelligence</p>
        </div>
      </div>

      <p className="px-5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Workspace</p>
      <nav className="flex flex-col gap-0.5 px-3">
        {ITEMS.map(({ id, label, icon: Icon }) => {
          const active = view === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                active ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {active && <span className="absolute inset-y-1.5 left-0 w-1 rounded-r-full bg-blue-600" />}
              <Icon className={`h-4 w-4 ${active ? "text-blue-600" : "text-slate-400"}`} />
              {label}
              {id === "faults" && faults > 0 && (
                <span className="ml-auto rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">{faults}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mx-4 mt-auto mb-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="flex items-baseline justify-between">
          <p className="text-xs font-medium text-slate-500">Cores opened</p>
          <p className="text-xs font-semibold text-emerald-700">{pct}%</p>
        </div>
        <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
          {openedCount.toLocaleString()}
          <span className="text-sm font-medium text-slate-400"> / {buildingCount.toLocaleString()}</span>
        </p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-[11px] text-slate-400">buildings done</p>
      </div>
    </aside>
  );
}
