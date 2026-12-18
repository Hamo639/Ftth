"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Boxes,
  Cable,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Download,
  Info,
  Loader2,
  Network,
  Waypoints,
} from "lucide-react";
import type { BomItem, DataCheck, Report } from "@/lib/api";

interface MaterialsViewProps {
  report: Report;
  onDownload: () => void;
  onTracker: () => void;
  trackerBusy: boolean;
  downloading: boolean;
}

function amount(item: BomItem, value: number | undefined): string {
  if (!value) return "—";
  return item.unit === "m" ? `${Math.round(value).toLocaleString()} m` : value.toLocaleString();
}

const GROUPS: { id: string; title: string; hint: string }[] = [
  { id: "Boxes", title: "Boxes", hint: "One line per product code in the drawing" },
  { id: "Cables", title: "Pre-connectorised cables", hint: "Pieces, by the standard length written on each box" },
  { id: "Feeder", title: "Feeder", hint: "Feeder cable by the metre (per cable layer) and splice closures" },
  { id: "Drawn", title: "Drawn lengths (reference)", hint: "Measured along the drawn lines, no slack" },
];

const SEVERITY = {
  ok: { icon: CheckCircle2, color: "text-emerald-600", bg: "bg-white", ring: "ring-slate-200" },
  info: { icon: Info, color: "text-blue-600", bg: "bg-white", ring: "ring-slate-200" },
  warning: { icon: AlertTriangle, color: "text-amber-600", bg: "bg-amber-50", ring: "ring-amber-200" },
} as const;

function DataCheckPanel({ check }: { check: DataCheck }) {
  const types = Object.entries(check.by_type).filter(([, n]) => n > 0);
  const shown = check.checks.filter((c) => c.severity !== "ok");
  const passed = check.checks.length - shown.length;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            {check.warnings ? (
              <AlertTriangle className="h-5 w-5 text-amber-600" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            )}
            Data check
          </h2>
          <p className="mt-1 text-sm text-slate-600" dir="rtl">
            كل الـ {check.boxes_on_map.toLocaleString()} بوكس اللي على الخريطة الأساسية متحسبين في الخامات (
            {types.map(([t, n]) => `${n.toLocaleString()} ${t}`).join(" · ")}).
          </p>
        </div>
        <p className="text-xs text-slate-500">
          {passed} checks passed · {shown.length} to look at
        </p>
      </div>

      <div className="mt-3 space-y-2">
        {shown.map((c) => {
          const s = SEVERITY[c.severity];
          const Icon = s.icon;
          return (
            <details key={c.id} className={`group rounded-xl p-3 ring-1 ${s.bg} ${s.ring}`}>
              <summary className="flex cursor-pointer list-none items-start gap-2.5">
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${s.color}`} />
                <span className="flex-1">
                  <span className="block text-sm font-semibold text-slate-900" dir="rtl">
                    {c.title_ar} <span className="tabular-nums">({c.count.toLocaleString()})</span>
                  </span>
                  <span className="block text-xs text-slate-500">{c.title}</span>
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180" />
              </summary>
              {c.note_ar && (
                <p className="mt-2 text-xs text-slate-600" dir="rtl">
                  {c.note_ar}
                </p>
              )}
              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                {c.items.join(" · ")}
                {c.count > c.items.length && ` … +${(c.count - c.items.length).toLocaleString()} more (full list in Excel)`}
              </p>
            </details>
          );
        })}
      </div>
    </section>
  );
}

function Card({ icon: Icon, label, value, sub }: { icon: typeof Boxes; label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
        <Icon className="h-4.5 w-4.5" />
      </div>
      <p className="mt-3 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      {sub && <p className="mt-0.5 text-[11px] text-slate-400">{sub}</p>}
    </div>
  );
}

export default function MaterialsView({ report, onDownload, downloading, onTracker, trackerBusy }: MaterialsViewProps) {
  const bom = report.bom;
  const [x, setX] = useState<string>("all");

  const totals = useMemo(() => {
    if (!bom) return null;
    const pick = (pred: (i: BomItem) => boolean) =>
      bom.items.filter(pred).reduce((n, i) => n + (x === "all" ? i.total : (i.per_x[x] ?? 0)), 0);
    return {
      fats: pick((i) => i.group === "Boxes" && i.item.includes("FAT")),
      closures: pick((i) => i.group === "Boxes" && i.item.toLowerCase().includes("closure")),
      hubs: pick((i) => i.group === "Boxes" && (i.item.startsWith("Hub") || i.item === "HW-Hubbox")),
      cables: pick((i) => i.group === "Cables" && i.unit === "pcs"),
    };
  }, [bom, x]);

  if (!bom || !totals) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <p className="font-semibold text-slate-900">Materials are not in this saved copy yet</p>
        <p className="mt-1 text-sm text-slate-500" dir="rtl">
          ارفع نفس الرسمة تاني (All drawings ← Upload) عشان يتحسب حصر الخامات. الكور والأعطال هتفضل زي ما هي.
        </p>
      </div>
    );
  }

  const groups = GROUPS.map((g) => ({ ...g, items: bom.items.filter((i) => i.group === g.id) })).filter(
    (g) => g.items.length > 0,
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Materials</h1>
          <p className="mt-1 text-sm text-slate-500">Counted from the design drawing, per X-Box and in total.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={x}
            onChange={(e) => setX(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm"
          >
            <option value="all">All X-Boxes</option>
            {bom.xboxes.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onDownload}
            disabled={downloading}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
          >
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Excel
          </button>
          <button
            type="button"
            onClick={onTracker}
            disabled={trackerBusy}
            title="One sheet per X-Box: required vs installed, % done, what is missing"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
          >
            {trackerBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardCheck className="h-4 w-4" />}
            Tracker
          </button>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card icon={Boxes} label="FATs" value={totals.fats.toLocaleString()} />
        <Card icon={Waypoints} label="Closures" value={totals.closures.toLocaleString()} />
        <Card icon={Network} label="Hubs" value={totals.hubs.toLocaleString()} />
        <Card icon={Cable} label="Pre-connectorised cables" value={totals.cables.toLocaleString()} sub="pieces, all lengths" />
      </section>

      {report.check && <DataCheckPanel check={report.check} />}

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
        {groups.map((g) => (
          <section key={g.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 className="font-semibold text-slate-900">{g.title}</h2>
              <p className="text-xs text-slate-500">{g.hint}</p>
            </div>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {g.items.map((i) => (
                  <tr key={i.item}>
                    <td className="px-4 py-2.5">
                      <p className="text-slate-800">{i.item}</p>
                      {i.code && <p className="font-mono text-[11px] text-slate-400">{i.code}</p>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                      {amount(i, x === "all" ? i.total : i.per_x[x])}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">Per X-Box</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="sticky left-0 bg-slate-50 px-4 py-2 text-left">Item</th>
                {bom.xboxes.map((v) => (
                  <th key={v} className="px-3 py-2 text-right">
                    {v}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bom.items.map((i) => (
                <tr key={i.item}>
                  <td className="sticky left-0 whitespace-nowrap bg-white px-4 py-2 text-slate-800">{i.item}</td>
                  {bom.xboxes.map((v) => (
                    <td key={v} className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-700">
                      {i.per_x[v] ? (i.unit === "m" ? Math.round(i.per_x[v]).toLocaleString() : i.per_x[v]) : ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-xs text-slate-400">
        Pre-connectorised cables: one per box (QLC 4-core into each hub, single-core into each closure and FAT), at the
        standard length written on the box. Drawn lengths are for reference only.
      </p>
    </div>
  );
}
