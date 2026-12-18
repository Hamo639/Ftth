"use client";

import type { Install } from "@/lib/installs";
import { useMemo, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import type { Report } from "@/lib/api";
import { type CoreEntry, STATUS, type Status, statusOf } from "@/lib/cores";
import type { Fault } from "@/lib/faults";
import { xboxNumber } from "@/lib/geo";

interface DailyReportProps {
  report: Report;
  entries: Record<string, CoreEntry>;
  faults?: Fault[];
  installs?: Record<string, Install>;
}

interface Tally {
  done: number;
  duct: number;
  none: number;
  cores: number;
  progress: number;
  problems: number;
}

const empty = (): Tally => ({ done: 0, duct: 0, none: 0, cores: 0, progress: 0, problems: 0 });

function localDay(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function add(t: Tally, status: Status, cores: number | null) {
  if (status === "done") t.done += 1;
  if (status === "duct") t.duct += 1;
  if (status === "no_cores") t.none += 1;
  if (status === "in_progress") t.progress += 1;
  if (status === "blocked") t.problems += 1;
  if (status === "done" || status === "duct" || status === "in_progress") t.cores += cores ?? 0;
}

function Card({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-500" dir="rtl">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
        {label}
      </div>
      <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">{value.toLocaleString()}</p>
    </div>
  );
}

export default function DailyReport({ report, entries, faults = [], installs = {} }: DailyReportProps) {
  const [day, setDay] = useState(() => localDay(new Date().toISOString()));
  const [copied, setCopied] = useState(false);

  const data = useMemo(() => {
    const xOf = new Map(report.map.buildings.map((b) => [b.rmsid, b.xbox]));
    const total = empty();
    const people = new Map<string, Tally>();
    const perX = new Map<string, Tally>();
    const problems: { id: string; x: string; issues: string[]; note: string; by: string }[] = [];
    for (const [id, e] of Object.entries(entries)) {
      if (!e.updated || localDay(e.updated) !== day) continue;
      const st = statusOf(e);
      if (st === "not_started") continue;
      const who = e.updatedBy || "—";
      const x = xOf.get(id) ?? "?";
      for (const t of [total, people.get(who) ?? people.set(who, empty()).get(who)!, perX.get(x) ?? perX.set(x, empty()).get(x)!]) {
        add(t, st, e.cores);
      }
      if (st === "blocked") problems.push({ id, x, issues: e.issues, note: e.note, by: who });
    }
    return {
      total,
      people: [...people.entries()].sort((a, b) => b[1].done + b[1].duct - (a[1].done + a[1].duct)),
      perX: [...perX.entries()].sort((a, b) => xboxNumber(a[0]) - xboxNumber(b[0])),
      problems: problems.sort((a, b) => xboxNumber(a.x) - xboxNumber(b.x) || a.id.localeCompare(b.id)),
    };
  }, [entries, day, report.map.buildings]);

  const faultDay = useMemo(
    () => ({
      reported: faults.filter((f) => localDay(f.reportedAt) === day),
      fixed: faults.filter((f) => f.fixedAt && localDay(f.fixedAt) === day),
      open: faults.filter((f) => !f.fixedAt),
    }),
    [faults, day],
  );

  // boxes and cables recorded on this day (last change of each box)
  const installDay = useMemo(() => {
    const byKey = new Map(report.map.devices.map((d) => [`${d.xbox}/${d.name}`, d]));
    let boxes = 0, cables = 0, metres = 0;
    const problems: string[] = [];
    const perX = new Map<string, { boxes: number; cables: number }>();
    for (const [key, i] of Object.entries(installs)) {
      if (!i.updatedAt || localDay(i.updatedAt) !== day) continue;
      const d = byKey.get(key);
      const x = key.split("/")[0];
      const r = perX.get(x) ?? perX.set(x, { boxes: 0, cables: 0 }).get(x)!;
      if (i.status === "installed") { boxes++; r.boxes++; }
      if (i.cableStatus === "installed") {
        cables++; r.cables++;
        metres += i.cableActual ?? (d ? Number.parseFloat(d.cable_length) || 0 : 0);
      }
      if (i.status === "problem" || i.cableStatus === "problem") problems.push(`${key}${i.note ? ` — ${i.note}` : ""}`);
    }
    return { boxes, cables, metres, problems, perX: [...perX.entries()].sort((a, b) => xboxNumber(a[0]) - xboxNumber(b[0])) };
  }, [installs, day, report.map.devices]);

  const message = useMemo(() => {
    const t = data.total;
    const lines = [
      `📋 تقرير يوم ${day}`,
      `📁 ${report.source}`,
      "",
      `✅ عماير خلصت: ${t.done + t.duct}${t.duct ? ` (منها ${t.duct} بمواسير)` : ""}`,
      `🔌 كور اتفتحت: ${t.cores}`,
    ];
    if (t.none) lines.push(`🟣 لا يتم فتح كور: ${t.none}`);
    if (t.progress) lines.push(`🟡 شغالة: ${t.progress}`);
    if (t.problems) lines.push(`⛔ مشاكل: ${t.problems}`);
    if (data.people.length) {
      lines.push("", "👷 الفريق:");
      for (const [who, p] of data.people) lines.push(`• ${who}: ${p.done + p.duct} عمارة · ${p.cores} كور`);
    }
    if (data.perX.length) {
      lines.push("", "📍 حسب الـ X:");
      for (const [x, p] of data.perX) lines.push(`• ${x}: ${p.done + p.duct} عمارة · ${p.cores} كور`);
    }
    if (data.problems.length) {
      lines.push("", "⛔ المشاكل:");
      for (const p of data.problems) {
        const why = [p.issues.join("، "), p.note].filter(Boolean).join(" — ");
        lines.push(`• ${p.id} (${p.x})${why ? `: ${why}` : ""}`);
      }
    }
    const id = installDay;
    if (id.boxes || id.cables || id.problems.length) {
      lines.push("", `📦 التركيب: ${id.boxes} بوكس · ${id.cables} كابل · ${Math.round(id.metres)} م كابل`);
      for (const [x, r] of id.perX) if (r.boxes || r.cables) lines.push(`• ${x}: ${r.boxes} بوكس · ${r.cables} كابل`);
      for (const p of id.problems) lines.push(`⛔ ${p}`);
    }
    const fd = faultDay;
    if (fd.reported.length || fd.fixed.length || fd.open.length) {
      lines.push("", `🚨 الأعطال: ${fd.reported.length} جديد · ${fd.fixed.length} اتصلح · ${fd.open.length} لسه مفتوح`);
      for (const f of fd.open) lines.push(`• ${f.boxKey}${f.kind ? `: ${f.kind}` : ""}${f.description ? ` — ${f.description}` : ""}`);
    }
    return lines.join("\n");
  }, [data, day, report.source, faultDay, installDay]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the text is still on screen to select */
    }
  }

  const t = data.total;
  const nothing =
    t.done + t.duct + t.none + t.progress + t.problems === 0 && !faultDay.reported.length && !faultDay.fixed.length &&
    !installDay.boxes && !installDay.cables && !installDay.problems.length;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Daily report</h1>
          <p className="mt-1 text-sm text-slate-500">What the team recorded on one day, ready to send.</p>
        </div>
        <input
          type="date"
          value={day}
          max={localDay(new Date().toISOString())}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm"
        />
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card label="عماير خلصت" value={t.done + t.duct} color={STATUS.done.color} />
        <Card label="منها بمواسير" value={t.duct} color={STATUS.duct.color} />
        <Card label="كور اتفتحت" value={t.cores} color="var(--color-slate-900)" />
        <Card label="مشاكل" value={t.problems} color={STATUS.blocked.color} />
        <Card label="بوكسات اتركبت" value={installDay.boxes} color="#16a34a" />
        <Card label="كابلات اتركبت" value={installDay.cables} color="#2563eb" />
        <Card label="متر كابل" value={Math.round(installDay.metres)} color="#0f766e" />
        <Card label="مشاكل تركيب" value={installDay.problems.length} color="#dc2626" />
      </section>

      {nothing ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-500">
          Nothing recorded on {day}.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <div className="space-y-4">
            {[
              ["Team", data.people],
              ["By X-Box", data.perX],
            ].map(([title, rows]) => (
              <section key={title as string} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">{title as string}</h2>
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2" />
                      <th className="px-4 py-2 text-right">Done</th>
                      <th className="px-4 py-2 text-right">Ducts</th>
                      <th className="px-4 py-2 text-right">Cores</th>
                      <th className="px-4 py-2 text-right">Problems</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(rows as [string, Tally][]).map(([name, r]) => (
                      <tr key={name}>
                        <td className="px-4 py-2.5 font-medium text-slate-900" dir="auto">
                          {name}
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{r.done + r.duct}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-slate-500">{r.duct}</td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{r.cores}</td>
                        <td className={`px-4 py-2.5 text-right tabular-nums ${r.problems ? "text-red-600" : "text-slate-400"}`}>
                          {r.problems}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}

            {data.problems.length > 0 && (
              <section className="overflow-hidden rounded-2xl border border-red-200 bg-white shadow-sm">
                <h2 className="border-b border-red-100 bg-red-50 px-4 py-3 font-semibold text-red-800">Problems</h2>
                <ul className="divide-y divide-slate-100">
                  {data.problems.map((p) => (
                    <li key={p.id} className="px-4 py-3 text-sm">
                      <p className="font-medium text-slate-900">
                        {p.id} <span className="font-normal text-slate-500">· {p.x} · {p.by}</span>
                      </p>
                      {(p.issues.length > 0 || p.note) && (
                        <p className="mt-0.5 text-red-700" dir="rtl">
                          {[p.issues.join("، "), p.note].filter(Boolean).join(" — ")}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <section className="h-fit rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-0">
            <h2 className="font-semibold text-slate-900">WhatsApp message</h2>
            <pre
              className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-sans text-sm leading-relaxed text-slate-800"
              dir="rtl"
            >
              {message}
            </pre>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={copy}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(message)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#25D366] px-3 py-2.5 text-sm font-semibold text-white transition hover:brightness-95"
              >
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </a>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Counts each building by its latest save on this day, under the engineer who saved it last.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
