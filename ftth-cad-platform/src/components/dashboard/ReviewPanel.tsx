"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown } from "lucide-react";
import type { Report } from "@/lib/api";
import { type CoreEntry, needsCheck } from "@/lib/cores";
import { designLength, type Install, installKey, isInstallable } from "@/lib/installs";

/** Numbers that need a second look before you sign: problems, cores vs floors, cores done with the
 * box not installed, cable without its box, actual cable different from the drawing. */
export interface ReviewItem {
  severity: 0 | 1; // 0 = problem, 1 = check
  x: string;
  what: string;
  text: string;
  handle: string; // building or box to open on the map
}

const shortId = (id: string) => id.replace(/^A-[A-Z]+_/, "");

export function reviewItems(report: Report, cores: Record<string, CoreEntry>, installs: Record<string, Install>): ReviewItem[] {
  const out: ReviewItem[] = [];
  const fatsOn = new Map<string, typeof report.map.devices>();
  for (const d of report.map.devices) {
    if (d.block !== "FAT_8P" || !d.building) continue;
    const list = fatsOn.get(d.building) ?? [];
    list.push(d);
    fatsOn.set(d.building, list);
  }
  for (const b of report.map.buildings) {
    const e = cores[b.rmsid];
    if (!e) continue;
    const done = e.status === "done" || e.status === "duct";
    const own = fatsOn.get(b.handle) ?? [];
    const item = (severity: 0 | 1, text: string) => out.push({ severity, x: b.xbox, what: shortId(b.rmsid), text, handle: b.handle });
    if (e.status === "blocked") item(0, `مشكلة مفتوحة${e.issues.length ? ": " + e.issues.join("، ") : ""}${e.note ? " · " + e.note : ""}`);
    if (done && e.cores == null) item(1, "الكور خلصت ومفيش عدد كور متسجل");
    if (needsCheck(e, b.floors)) item(1, `الكور (${e.cores}) قد أو أكتر من الأدوار (${e.floors ?? b.floors})`);
    if (done && own.length && !own.some((d) => installs[installKey(d)]?.status === "installed"))
      item(1, `الكور خلصت والبوكس (${own.map((d) => d.name).join(", ")}) لسه ماتسجلش`);
  }
  for (const d of report.map.devices) {
    if (!isInstallable(d)) continue;
    const i = installs[installKey(d)];
    if (!i) continue;
    const item = (severity: 0 | 1, text: string) => out.push({ severity, x: d.xbox, what: d.name, text, handle: d.handle });
    if (i.status === "problem") item(0, `مشكلة في البوكس${i.note ? ": " + i.note : ""}`);
    if (i.cableStatus === "problem") item(0, `مشكلة في الكابل${i.note ? ": " + i.note : ""}`);
    if (i.cableStatus === "installed" && i.status !== "installed") item(1, "الكابل متسجل اتركب والبوكس لسه");
    const design = designLength(d);
    if (i.cableActual != null && design != null && i.cableActual !== design) item(1, `الكابل الفعلي ${i.cableActual} م والرسمة ${design} م`);
  }
  const xn = (x: string) => Number.parseInt(x.slice(1), 10) || 999;
  return out.sort((a, b) => a.severity - b.severity || xn(a.x) - xn(b.x));
}

interface ReviewPanelProps {
  report: Report;
  cores: Record<string, CoreEntry>;
  installs: Record<string, Install>;
  onOpen: (x: string, handle: string) => void;
}

export default function ReviewPanel({ report, cores, installs, onOpen }: ReviewPanelProps) {
  const items = useMemo(() => reviewItems(report, cores, installs), [report, cores, installs]);
  const [all, setAll] = useState(false);
  const [x, setX] = useState("all");
  const xs = useMemo(() => [...new Set(items.map((i) => i.x))], [items]);
  const shown = items.filter((i) => x === "all" || i.x === x);
  const list = all ? shown : shown.slice(0, 8);
  const problems = shown.filter((i) => i.severity === 0).length;

  if (!items.length) {
    return (
      <section className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800" dir="rtl">
        <CheckCircle2 className="h-5 w-5" /> مفيش حاجة محتاجة مراجعة
      </section>
    );
  }
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
            <AlertTriangle className="h-4.5 w-4.5" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">محتاج مراجعة</h2>
            <p className="text-xs text-slate-500">
              {shown.length} حاجة · {problems} مشكلة مفتوحة · قبل ما تمضي الاستلام
            </p>
          </div>
        </div>
        <select
          value={x}
          onChange={(e) => setX(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-700"
        >
          <option value="all">كل الـ X</option>
          {xs.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <ul className="divide-y divide-slate-100">
        {list.map((it, k) => (
          <li key={`${it.handle}-${k}`}>
            <button
              type="button"
              onClick={() => onOpen(it.x, it.handle)}
              className="flex w-full items-start gap-3 px-5 py-3 text-right transition hover:bg-slate-50"
            >
              <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${it.severity === 0 ? "bg-red-500" : "bg-amber-500"}`} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-bold text-slate-900" dir="ltr">
                  {it.what}
                </span>{" "}
                <span className="text-xs text-slate-400">{it.x}</span>
                <span className="block text-slate-600">{it.text}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {shown.length > 8 && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="flex w-full items-center justify-center gap-1.5 border-t border-slate-100 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-50/50"
        >
          {all ? "أقل" : `عرض الكل (${shown.length})`}
          <ChevronDown className={`h-4 w-4 transition ${all ? "rotate-180" : ""}`} />
        </button>
      )}
    </section>
  );
}
