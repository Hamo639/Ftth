"use client";

import { useMemo, useState } from "react";
import { Cable, ChevronDown, Download, FileUp, HardHat, Loader2, MapPin, Package, Search, TriangleAlert } from "lucide-react";
import type { MapBuilding, MapDevice, Report } from "@/lib/api";
import { xboxNumber } from "@/lib/geo";
import {
  designLength,
  type Install,
  installColor,
  installKey,
  type InstallsApi,
  isInstallable,
} from "@/lib/installs";
import BoxInstall, { InstallDot } from "./BoxInstall";

const PAGE = 40; // building groups shown before "show more"

type Filter = "all" | "todo" | "half" | "done" | "problem" | "changed";

const FILTERS: { id: Filter; label: string; color?: string }[] = [
  { id: "all", label: "الكل" },
  { id: "todo", label: "لسه", color: "#94a3b8" },
  { id: "half", label: "نص (بوكس أو كابل)", color: "#f59e0b" },
  { id: "done", label: "بوكس + كابل", color: "#16a34a" },
  { id: "problem", label: "مشكلة", color: "#dc2626" },
  { id: "changed", label: "طول مختلف عن الرسمة", color: "#b45309" },
];

function stateOf(i: Install | undefined): Exclude<Filter, "all" | "changed"> {
  if (!i) return "todo";
  if (i.status === "problem" || i.cableStatus === "problem") return "problem";
  if (i.status === "installed" && i.cableStatus === "installed") return "done";
  if (i.status === "installed" || i.cableStatus === "installed") return "half";
  return "todo";
}

const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

interface Group {
  key: string;
  xbox: string;
  building: MapBuilding | null; // null = hubs, closures and boxes not on a building
  boxes: MapDevice[];
}

interface InstallViewProps {
  report: Report;
  installs: InstallsApi;
  onShowOnMap: (handle: string) => void;
  onDownload: () => void;
  downloading: boolean;
  onContractor: (xbox: string) => void; // "" = all X-Boxes
  contractorBusy: boolean;
  onImport: () => void;
  initialX?: string | null;
}

/** Boxes and cables to install, X-Box by X-Box, building by building. */
export default function InstallView({
  report,
  installs,
  onShowOnMap,
  onDownload,
  downloading,
  onContractor,
  contractorBusy,
  onImport,
  initialX,
}: InstallViewProps) {
  const { map } = report;
  const all = useMemo(() => map.devices.filter(isInstallable), [map.devices]);
  const xboxes = useMemo(
    () => [...new Set(all.map((d) => d.xbox).filter((v) => /^X\d+$/.test(v)))].sort((a, b) => xboxNumber(a) - xboxNumber(b)),
    [all],
  );
  const [x, setX] = useState<string>(() => initialX ?? xboxes[0] ?? "all");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null); // handle of the box being edited

  const byHandle = useMemo(() => new Map(map.buildings.map((b) => [b.handle, b])), [map.buildings]);
  const get = (d: MapDevice) => installs.installs[installKey(d)];

  const scope = useMemo(() => all.filter((d) => x === "all" || d.xbox === x), [all, x]);

  const stats = useMemo(() => {
    const s = { boxes: scope.length, boxIn: 0, cableIn: 0, problems: 0, design: 0, used: 0, designDone: 0 };
    const c: Record<Filter, number> = { all: scope.length, todo: 0, half: 0, done: 0, problem: 0, changed: 0 };
    for (const d of scope) {
      const i = installs.installs[installKey(d)];
      const len = designLength(d) ?? 0;
      s.design += len;
      if (i?.status === "installed") s.boxIn += 1;
      if (i?.cableStatus === "installed") {
        s.cableIn += 1;
        s.used += i.cableActual ?? len;
        s.designDone += len;
      }
      const st = stateOf(i);
      c[st] += 1;
      if (st === "problem") s.problems += 1;
      if (i?.cableActual != null && i.cableActual !== designLength(d)) c.changed += 1;
    }
    return { ...s, counts: c };
  }, [scope, installs.installs]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const keep = (d: MapDevice) => {
      const i = installs.installs[installKey(d)];
      if (filter === "changed") return i?.cableActual != null && i.cableActual !== designLength(d);
      return filter === "all" || stateOf(i) === filter;
    };
    const map = new Map<string, Group>();
    for (const d of scope) {
      if (!keep(d)) continue;
      const b = d.block === "FAT_8P" ? byHandle.get(d.building) ?? null : null;
      if (q && ![d.name, b?.rmsid ?? "", b?.name ?? ""].some((v) => v.toLowerCase().includes(q))) continue;
      const key = `${d.xbox}|${b ? b.handle : "~outdoor"}`;
      const g = map.get(key) ?? { key, xbox: d.xbox, building: b, boxes: [] };
      g.boxes.push(d);
      map.set(key, g);
    }
    const list = [...map.values()];
    for (const g of list) g.boxes.sort((a, b) => natural(a.name, b.name));
    return list.sort(
      (a, b) =>
        xboxNumber(a.xbox) - xboxNumber(b.xbox) ||
        Number(!a.building) - Number(!b.building) ||
        natural(a.boxes[0].name, b.boxes[0].name),
    );
  }, [scope, filter, query, byHandle, installs.installs]);

  const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
  const reset = () => setLimit(PAGE);

  return (
    <div className="mx-auto max-w-5xl space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <Cable className="h-5 w-5 text-blue-600" /> Installation
          </h1>
          <p className="mt-1 text-sm text-slate-500" dir="rtl">
            البوكسات والكابلات اللي بتتركب، منطقة منطقة وعمارة عمارة. علّم «بوكس» و«كابل»، واكتب الطول الفعلي لو اختلف.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onImport}
            title="Excel exported from the offline copy / phone app"
            className="flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <FileUp className="h-4 w-4 text-blue-600" />
            رفع Excel الموبايل
          </button>
          <button
            type="button"
            onClick={() => onContractor(x === "all" ? "" : x)}
            disabled={contractorBusy}
            title="Cores, actual vs drawing cable, problems — for the contractor"
            className="flex shrink-0 items-center gap-2 rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-amber-600 disabled:opacity-60"
          >
            {contractorBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <HardHat className="h-4 w-4" />}
            شيت المقاول · {x === "all" ? "كل الـ X" : x}
          </button>
          <button
            type="button"
            onClick={onDownload}
            disabled={downloading}
            className="flex shrink-0 items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Excel
          </button>
        </div>
      </div>

      {installs.error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {installs.error} — run supabase/010_box_installs.sql
        </p>
      )}

      {/* progress tiles */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { icon: Package, label: "بوكسات اتركبت", a: stats.boxIn, b: stats.boxes, color: "bg-emerald-500" },
          { icon: Cable, label: "كابلات اتركبت", a: stats.cableIn, b: stats.boxes, color: "bg-emerald-500" },
          { icon: Cable, label: "متر كابل اتركب", a: stats.used, b: stats.design, color: "bg-blue-500", metres: true },
          { icon: TriangleAlert, label: "مشاكل", a: stats.problems, b: 0, color: "bg-red-500" },
        ].map((t) => (
          <div key={t.label} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" dir="rtl">
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <t.icon className="h-3.5 w-3.5" /> {t.label}
            </p>
            <p className={`mt-1 text-xl font-bold tabular-nums ${t.label === "مشاكل" && t.a ? "text-red-600" : ""}`}>
              {t.a.toLocaleString()}
              {t.b ? <span className="text-sm font-medium text-slate-400"> / {t.b.toLocaleString()}</span> : null}
            </p>
            {t.b > 0 && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" dir="ltr">
                <div className={`h-full rounded-full ${t.color}`} style={{ width: `${Math.min(100, pct(t.a, t.b))}%` }} />
              </div>
            )}
            {t.metres && stats.designDone !== stats.used && stats.cableIn > 0 && (
              <p className="mt-1 text-[11px] text-amber-700">
                الرسمة لنفس الكابلات {stats.designDone.toLocaleString()} م
              </p>
            )}
          </div>
        ))}
      </div>

      {/* filters */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={x}
            onChange={(e) => {
              setX(e.target.value);
              reset();
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm"
          >
            <option value="all">All X-Boxes</option>
            {xboxes.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                reset();
              }}
              placeholder="Search box or building (H2L1B3, B0202)"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm shadow-sm placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" dir="rtl">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFilter(f.id);
                reset();
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                filter === f.id ? "bg-slate-900 text-white dark:text-slate-950" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {f.color && <span className="h-2 w-2 rounded-full" style={{ background: f.color }} />}
              {f.label}
              <span className={`tabular-nums ${filter === f.id ? "text-white/70" : "text-slate-400"}`}>
                {stats.counts[f.id].toLocaleString()}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* building groups */}
      <div className="space-y-3">
        {groups.slice(0, limit).map((g) => {
          const boxIn = g.boxes.filter((d) => get(d)?.status === "installed").length;
          const cableIn = g.boxes.filter((d) => get(d)?.cableStatus === "installed").length;
          return (
            <section key={g.key} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <header className="flex items-center gap-3 border-b border-slate-100 bg-slate-50 px-3 py-2">
                <span className="rounded-md bg-white px-1.5 py-0.5 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200">
                  {g.xbox}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {g.building ? g.building.rmsid : "هابات وكلوجرات"}
                    {g.building?.name && <span className="font-normal text-slate-500"> · {g.building.name}</span>}
                  </p>
                  <p className="text-[11px] text-slate-500" dir="rtl">
                    {g.building?.floors ? `${g.building.floors} دور · ` : ""}
                    بوكس {boxIn}/{g.boxes.length} · كابل {cableIn}/{g.boxes.length}
                  </p>
                </div>
                {g.building && (
                  <button
                    type="button"
                    onClick={() => onShowOnMap(g.building!.handle)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                  >
                    <MapPin className="h-3.5 w-3.5" /> Map
                  </button>
                )}
              </header>
              <ul className="divide-y divide-slate-100">
                {g.boxes.map((d) => (
                  <BoxRow
                    key={d.handle}
                    device={d}
                    install={get(d)}
                    open={open === d.handle}
                    onToggle={() => setOpen(open === d.handle ? null : d.handle)}
                    installs={installs}
                  />
                ))}
              </ul>
            </section>
          );
        })}
        {groups.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500" dir="rtl">
            مفيش بوكسات بالفلتر ده.
          </p>
        )}
        {groups.length > limit && (
          <button
            type="button"
            onClick={() => setLimit(limit + PAGE)}
            className="w-full rounded-xl border border-slate-200 bg-white py-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Show more ({(groups.length - limit).toLocaleString()} buildings left)
          </button>
        )}
      </div>
    </div>
  );
}

function BoxRow({
  device: d,
  install: i,
  open,
  onToggle,
  installs,
}: {
  device: MapDevice;
  install: Install | undefined;
  open: boolean;
  onToggle: () => void;
  installs: InstallsApi;
}) {
  const key = installKey(d);
  const design = designLength(d);
  const changed = i?.cableActual != null && i.cableActual !== design;
  const tick = (on: boolean, problem: boolean) =>
    `min-w-14 rounded-lg border px-2.5 py-2 text-xs font-bold transition ${
      problem
        ? "border-red-600 bg-red-600 text-white"
        : on
          ? "border-emerald-600 bg-emerald-600 text-white"
          : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
    }`;
  return (
    <li className={open ? "bg-blue-50/40" : undefined}>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <InstallDot install={i} />
        <button type="button" onClick={onToggle} className="min-w-0 flex-1 text-left">
          <span className="text-sm font-semibold text-slate-900">{d.name}</span>
          <span className="text-xs text-slate-500">
            {" "}
            · {d.floor || "—"} · {d.kind ?? d.type}
          </span>
          <span className="block text-xs text-slate-500">
            cable {design ?? "—"} m
            {changed && <span className="font-semibold text-amber-700"> → {i?.cableActual} m</span>}
            {i?.note && <span className="text-slate-400"> · {i.note}</span>}
          </span>
        </button>
        <button
          type="button"
          className={tick(i?.status === "installed", i?.status === "problem")}
          onClick={() => installs.update(key, { status: i?.status === "installed" ? null : "installed" })}
          title="Box installed"
        >
          بوكس
        </button>
        <button
          type="button"
          className={tick(i?.cableStatus === "installed", i?.cableStatus === "problem")}
          onClick={() => installs.update(key, { cableStatus: i?.cableStatus === "installed" ? null : "installed" })}
          title="Cable installed"
        >
          كابل
        </button>
        <button type="button" onClick={onToggle} className="p-1 text-slate-400 hover:text-slate-700" aria-label="More">
          <ChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      {open && (
        <div className="border-t border-slate-100 px-3 pb-3 pt-3" style={{ borderLeft: `3px solid ${installColor(i) ?? "#cbd5e1"}` }}>
          <BoxInstall device={d} install={i} onChange={(patch) => installs.update(key, patch)} />
        </div>
      )}
    </li>
  );
}
