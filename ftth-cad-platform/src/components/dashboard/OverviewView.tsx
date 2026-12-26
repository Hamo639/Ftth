import { AlertTriangle, ArrowUpRight, Boxes, Building2, Cable, ClipboardCheck, Network, Users } from "lucide-react";
import type { Report } from "@/lib/api";
import { type CoreEntry, isOpened, needsCheck, STATUSES, statusOf } from "@/lib/cores";
import InstallPanel from "./InstallPanel";
import ReviewPanel from "./ReviewPanel";
import type { Fault } from "@/lib/faults";
import type { Install } from "@/lib/installs";
import ProgressPanel, { forecast } from "./ProgressPanel";
import { xboxNumber, zoneColor } from "@/lib/geo";

function toNumber(value: string): number {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : 0;
}

const TONES = {
  blue: "bg-blue-50 text-blue-600",
  violet: "bg-violet-50 text-violet-600",
  amber: "bg-amber-50 text-amber-600",
  teal: "bg-teal-50 text-teal-600",
  slate: "bg-slate-100 text-slate-600",
  rose: "bg-rose-50 text-rose-600",
} as const;

function Stat({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: typeof Boxes;
  tone: keyof typeof TONES;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-900/[0.03]">
      <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${TONES[tone]}`}>
        <Icon className="h-4.5 w-4.5" />
      </div>
      <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums text-slate-900">{value.toLocaleString()}</p>
      <p className="text-xs font-medium text-slate-500">{label}</p>
    </div>
  );
}

function Progress({ value, max, tone = "bg-emerald-500" }: { value: number; max: number; tone?: string }) {
  const pct = max ? Math.min(100, Math.round((100 * value) / max)) : 0;
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full ${tone} transition-all`} style={{ width: `${pct}%` }} />
    </div>
  );
}

interface Row {
  hubs: number;
  closures: number;
  fats: number;
  ports: number;
  buildings: number;
  users: number;
  opened: number;
  cores: number;
}

export default function OverviewView({
  report,
  cores,
  installs,
  onOpenMap,
  onOpenInstall,
  onOpenItem,
  faults = [],
}: {
  report: Report;
  cores: Record<string, CoreEntry>;
  installs: Record<string, Install>;
  onOpenInstall: (x: string) => void;
  onOpenMap: (x: string | null) => void;
  onOpenItem?: (x: string, handle: string) => void;
  faults?: Fault[];
}) {
  const { map } = report;
  const perX = new Map<string, Row>();
  const row = (x: string) => {
    if (!perX.has(x)) perX.set(x, { hubs: 0, closures: 0, fats: 0, ports: 0, buildings: 0, users: 0, opened: 0, cores: 0 });
    return perX.get(x)!;
  };
  for (const d of map.devices) {
    if (!d.xbox) continue;
    if (d.block === "HUB_BOX_4P") row(d.xbox).hubs += 1;
    else if (d.block === "Branch_box") row(d.xbox).closures += 1;
    else if (d.block === "FAT_8P") {
      row(d.xbox).fats += 1;
      row(d.xbox).ports += d.ports;
    }
  }
  let checks = 0;
  for (const b of map.buildings) {
    if (!b.xbox.startsWith("X")) continue;
    const r = row(b.xbox);
    r.buildings += 1;
    r.users += toNumber(b.pon_users);
    const entry = cores[b.rmsid];
    if (entry?.opened) {
      r.opened += 1;
      r.cores += entry.cores ?? 0;
    }
    if (needsCheck(entry, b.floors)) checks += 1;
  }
  const xboxes = [...perX.keys()].sort((a, b) => xboxNumber(a) - xboxNumber(b));
  const t = [...perX.values()].reduce(
    (s, r) => ({
      hubs: s.hubs + r.hubs,
      closures: s.closures + r.closures,
      fats: s.fats + r.fats,
      ports: s.ports + r.ports,
      users: s.users + r.users,
      opened: s.opened + r.opened,
      cores: s.cores + r.cores,
    }),
    { hubs: 0, closures: 0, fats: 0, ports: 0, users: 0, opened: 0, cores: 0 },
  );

  const colorOf = new Map(
    [...new Set(map.zones.map((z) => z.label).filter((l) => l.startsWith("X")))]
      .sort((a, b) => xboxNumber(a) - xboxNumber(b))
      .map((x, i) => [x, zoneColor(i)]),
  );
  // per X-Box: when its remaining buildings should be finished at its own rate
  const doneDates = new Map<string, string[]>();
  for (const b of map.buildings) {
    const e = cores[b.rmsid];
    if (e && isOpened(statusOf(e)) && e.doneAt) {
      if (!doneDates.has(b.xbox)) doneDates.set(b.xbox, []);
      doneDates.get(b.xbox)!.push(e.doneAt);
    }
  }
  const noCoresIn = new Map<string, number>();
  for (const b of map.buildings)
    if (statusOf(cores[b.rmsid]) === "no_cores") noCoresIn.set(b.xbox, (noCoresIn.get(b.xbox) ?? 0) + 1);
  const xForecast = (x: string, buildings: number) =>
    forecast(doneDates.get(x) ?? [], buildings - (noCoresIn.get(x) ?? 0));

  const byStatus: Record<string, number> = Object.fromEntries(STATUSES.map((st) => [st.id, 0]));
  for (const b of map.buildings) byStatus[statusOf(cores[b.rmsid])] += 1;
  const pctOpened = report.summary.buildings ? Math.round((100 * t.opened) / report.summary.buildings) : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Overview</h1>
        <p className="mt-1 text-sm text-slate-500">The whole drawing at a glance, and how far the field team has got.</p>
      </header>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm shadow-slate-900/[0.03] lg:col-span-2">
          <div className="flex items-start justify-between">
            <div>
              <p className="flex items-center gap-2 text-sm font-medium text-slate-500">
                <ClipboardCheck className="h-4 w-4 text-emerald-600" /> Field progress
              </p>
              <p className="mt-2 text-4xl font-bold tracking-tight tabular-nums text-slate-900">
                {pctOpened}%
                <span className="ml-2 text-base font-medium text-slate-400">
                  {t.opened.toLocaleString()} of {report.summary.buildings.toLocaleString()} buildings
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenMap(null)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Open map <ArrowUpRight className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-5 flex h-2.5 overflow-hidden rounded-full bg-slate-100">
            {STATUSES.filter((st) => st.id !== "not_started").map((st) => (
              <div
                key={st.id}
                className="h-full transition-all"
                style={{ width: `${(100 * byStatus[st.id]) / Math.max(1, map.buildings.length)}%`, background: st.color }}
              />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs" dir="rtl">
            {STATUSES.map((st) => (
              <span key={st.id} className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: st.color }} />
                {st.ar}
                <span className="font-semibold tabular-nums text-slate-900">{byStatus[st.id].toLocaleString()}</span>
              </span>
            ))}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-5">
            <div>
              <p className="text-xs font-medium text-slate-500">Cores opened</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {t.cores.toLocaleString()}
                <span className="text-sm font-medium text-slate-400"> / {t.ports.toLocaleString()} ports</span>
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Remaining buildings</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                {(report.summary.buildings - t.opened).toLocaleString()}
              </p>
            </div>
          </div>
        </div>

        <div
          className={`rounded-2xl border p-6 shadow-sm shadow-slate-900/[0.03] ${
            checks ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-white"
          }`}
        >
          <p className={`flex items-center gap-2 text-sm font-medium ${checks ? "text-amber-800" : "text-slate-500"}`}>
            <AlertTriangle className="h-4 w-4" /> Buildings to check
          </p>
          <p className="mt-2 text-4xl font-bold tabular-nums text-slate-900">{checks.toLocaleString()}</p>
          <p className="mt-3 text-sm text-slate-600" dir="rtl">
            عمارات عدد الكور فيها أكبر من أو يساوي عدد الأدوار. اتأكد من الـ building id.
          </p>
        </div>
      </section>

      <ProgressPanel report={report} entries={cores} />

      <ReviewPanel report={report} cores={cores} installs={installs} faults={faults} onOpen={(x, h) => (onOpenItem ? onOpenItem(x, h) : onOpenMap(x))} />
      <InstallPanel report={report} installs={installs} onOpen={onOpenInstall} />

      <section className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="X-Boxes" value={xboxes.length} icon={Network} tone="blue" />
        <Stat label="Hubs" value={t.hubs} icon={Network} tone="violet" />
        <Stat label="Closures" value={t.closures} icon={Cable} tone="amber" />
        <Stat label="FATs" value={t.fats} icon={Boxes} tone="teal" />
        <Stat label="Buildings" value={report.summary.buildings} icon={Building2} tone="slate" />
        <Stat label="PON users" value={t.users} icon={Users} tone="rose" />
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="font-semibold text-slate-900">X-Boxes</h2>
            <p className="text-xs text-slate-500">Click a row to open that X-Box alone on the map</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                {["X-Box", "Hubs", "Closures", "FATs", "Ports", "Buildings", "PON users", "Progress", "Cores", "Per day", "Finish"].map((h) => (
                  <th key={h} className="px-5 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {xboxes.map((x) => {
                const r = perX.get(x)!;
                const pct = r.buildings ? Math.round((100 * r.opened) / r.buildings) : 0;
                return (
                  <tr key={x} onClick={() => onOpenMap(x)} className="cursor-pointer transition hover:bg-blue-50/40">
                    <td className="px-5 py-3">
                      <span className="flex items-center gap-2.5 font-semibold text-slate-900">
                        <span className="h-3 w-3 rounded-sm" style={{ background: colorOf.get(x) ?? "#94a3b8" }} />
                        {x}
                      </span>
                    </td>
                    <td className="px-5 py-3 tabular-nums text-slate-600">{r.hubs}</td>
                    <td className="px-5 py-3 tabular-nums text-slate-600">{r.closures}</td>
                    <td className="px-5 py-3 tabular-nums text-slate-600">{r.fats}</td>
                    <td className="px-5 py-3 tabular-nums text-slate-600">{r.ports.toLocaleString()}</td>
                    <td className="px-5 py-3 tabular-nums text-slate-600">{r.buildings}</td>
                    <td className="px-5 py-3 tabular-nums text-slate-600">{r.users.toLocaleString()}</td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-24">
                          <Progress value={r.opened} max={r.buildings} />
                        </div>
                        <span className="w-16 text-xs tabular-nums text-slate-500">
                          {r.opened}/{r.buildings}
                        </span>
                        <span className="text-xs font-semibold tabular-nums text-slate-700">{pct}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 tabular-nums font-medium text-slate-900">{r.cores}</td>
                    {(() => {
                      const f = xForecast(x, r.buildings);
                      return (
                        <>
                          <td className="px-5 py-3 tabular-nums text-slate-600">{f.rate ? f.rate.toFixed(1) : "—"}</td>
                          <td className="whitespace-nowrap px-5 py-3 tabular-nums text-slate-600">
                            {f.remaining === 0 ? (
                              <span className="font-semibold text-emerald-700">Done</span>
                            ) : f.finish ? (
                              new Date(f.finish).toLocaleDateString(undefined, { day: "numeric", month: "short" })
                            ) : (
                              "—"
                            )}
                          </td>
                        </>
                      );
                    })()}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
