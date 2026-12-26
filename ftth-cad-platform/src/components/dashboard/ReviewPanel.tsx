"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Copy, MessageCircle } from "lucide-react";
import type { Fault } from "@/lib/faults";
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

// ------------------------------------------------------------------ WhatsApp: open problems of one X
export interface Problem {
  what: string;
  where: string;
  text: string;
}
const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

export function problemsOf(report: Report, x: string, cores: Record<string, CoreEntry>, installs: Record<string, Install>, faults: Fault[]) {
  const boxesOn = new Map<string, string[]>();
  for (const d of report.map.devices) {
    if (d.block !== "FAT_8P" || !d.building) continue;
    boxesOn.set(d.building, [...(boxesOn.get(d.building) ?? []), d.name]);
  }
  const rms = new Map(report.map.buildings.map((b) => [b.handle, b.rmsid]));
  const coresList: Problem[] = [];
  for (const b of report.map.buildings) {
    const e = cores[b.rmsid];
    if (b.xbox !== x || e?.status !== "blocked") continue;
    coresList.push({
      what: shortId(b.rmsid),
      where: (boxesOn.get(b.handle) ?? []).sort(natural).join(", "),
      text: [e.issues.join("، "), e.note].filter(Boolean).join(" · ") || "مشكلة في العمارة",
    });
  }
  const open = new Map<string, Fault[]>();
  for (const f of faults) if (!f.fixedAt) open.set(f.boxKey, [...(open.get(f.boxKey) ?? []), f]);
  const installList: Problem[] = [];
  for (const d of report.map.devices.filter((d) => d.xbox === x && isInstallable(d)).sort((a, b) => natural(a.name, b.name))) {
    const i = installs[installKey(d)];
    const parts = [i?.status === "problem" ? "البوكس" : "", i?.cableStatus === "problem" ? "الكابل" : ""].filter(Boolean);
    const fs = open.get(installKey(d)) ?? [];
    if (!parts.length && !fs.length) continue;
    const bid = d.building ? rms.get(d.building) : undefined;
    installList.push({
      what: d.name,
      where: [bid ? shortId(bid) : "", d.floor ?? ""].filter(Boolean).join(" · "),
      text: [
        parts.length ? parts.join(" + ") + (i?.note ? ": " + i.note : " فيه مشكلة") : "",
        ...fs.map((f) => "عطل: " + [f.kind, f.description].filter(Boolean).join(" - ")),
      ].filter(Boolean).join(" · "),
    });
  }
  return { cores: coresList, installs: installList };
}

const arCount = (n: number) => (n === 1 ? "مشكلة واحدة" : n === 2 ? "مشكلتين" : n <= 10 ? `${n} مشاكل` : `${n} مشكلة`);

export function problemsText(site: string, x: string, kind: "cores" | "installs", list: Problem[]) {
  const d = new Date();
  const lines = [`⚠️ *مشاكل ${kind === "cores" ? "الكور" : "التركيبات"} — ${x}*`, `${site} · ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`, ""];
  list.forEach((p, k) => lines.push(`${k + 1}. *${p.what}*${p.where ? `  (${p.where})` : ""}`, `   ${p.text}`));
  lines.push("", `الإجمالي: ${arCount(list.length)}`);
  return lines.join("\n");
}

function ProblemsBar({ report, cores, installs, faults }: { report: Report; cores: Record<string, CoreEntry>; installs: Record<string, Install>; faults: Fault[] }) {
  const xs = useMemo(
    () => [...new Set(report.map.devices.map((d) => d.xbox))].filter((v) => /^X\d+$/.test(v)).sort(natural),
    [report],
  );
  const all = useMemo(() => new Map(xs.map((v) => [v, problemsOf(report, v, cores, installs, faults)])), [xs, report, cores, installs, faults]);
  const firstWith = xs.find((v) => (all.get(v)?.cores.length ?? 0) + (all.get(v)?.installs.length ?? 0) > 0) ?? xs[0];
  const [picked, setPicked] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const x = picked && xs.includes(picked) ? picked : firstWith;
  if (!x) return null;
  const p = all.get(x)!;
  const site = report.source.replace(/\.dxf$/i, "").replace(/_LLD.*$/i, "");
  const send = (kind: "cores" | "installs") => window.open(`https://wa.me/?text=${encodeURIComponent(problemsText(site, x, kind, p[kind]))}`, "_blank");
  const copy = async (kind: "cores" | "installs") => {
    await navigator.clipboard.writeText(problemsText(site, x, kind, p[kind]));
    setCopied(kind);
    setTimeout(() => setCopied(null), 1800);
  };
  const Btn = ({ kind, label }: { kind: "cores" | "installs"; label: string }) => {
    const n = p[kind].length;
    return (
      <div className="flex overflow-hidden rounded-xl border border-slate-200">
        <button
          type="button"
          disabled={!n}
          onClick={() => send(kind)}
          className="flex items-center gap-2 bg-emerald-600 px-3.5 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-100 disabled:text-slate-400"
        >
          <MessageCircle className="h-4 w-4" /> {label} · {n}
        </button>
        <button type="button" disabled={!n} onClick={() => void copy(kind)} title="انسخ الرسالة" className="px-2.5 text-slate-500 hover:bg-slate-50 disabled:opacity-40">
          {copied === kind ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
    );
  };
  return (
    <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
      <span className="text-sm font-bold text-slate-700">💬 رسالة المشاكل للمقاول</span>
      <select value={x} onChange={(e) => setPicked(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-700">
        {xs.map((v) => {
          const n = (all.get(v)?.cores.length ?? 0) + (all.get(v)?.installs.length ?? 0);
          return (
            <option key={v} value={v}>
              {v}
              {n ? ` (${n})` : ""}
            </option>
          );
        })}
      </select>
      <Btn kind="cores" label="مشاكل الكور" />
      <Btn kind="installs" label="مشاكل التركيبات" />
    </div>
  );
}

interface ReviewPanelProps {
  report: Report;
  cores: Record<string, CoreEntry>;
  installs: Record<string, Install>;
  faults?: Fault[];
  onOpen: (x: string, handle: string) => void;
}

export default function ReviewPanel({ report, cores, installs, faults = [], onOpen }: ReviewPanelProps) {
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
      <ProblemsBar report={report} cores={cores} installs={installs} faults={faults} />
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
