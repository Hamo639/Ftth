"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle2, CircleDashed, Download, Gauge, Loader2, Search, Share2, XCircle } from "lucide-react";
import type { Report } from "@/lib/api";
import {
  FIBERS,
  fiberPlan,
  parsePower,
  PASS_MIN,
  passes,
  type PretestApi,
  type XBoxPlan,
  xboxPlans,
  type XBoxState,
  xboxSummary,
} from "@/lib/pretest";

const STATE: Record<XBoxState, { label: string; chip: string; dot: string }> = {
  not_tested: { label: "لسه", chip: "bg-slate-100 text-slate-600", dot: "bg-slate-300" },
  partial: { label: "ناقص", chip: "bg-amber-100 text-amber-800", dot: "bg-amber-400" },
  passed: { label: "ناجح", chip: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500" },
  failed: { label: "فيه ساقط", chip: "bg-red-100 text-red-700", dot: "bg-red-500" },
};

type Filter = "all" | XBoxState;

interface PretestViewProps {
  report: Report;
  pretest: PretestApi;
  onDownload: () => void;
  downloading: boolean;
}

export default function PretestView({ report, pretest, onDownload, downloading }: PretestViewProps) {
  const plans = useMemo(() => xboxPlans(report), [report]);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  const rows = useMemo(
    () => plans.map((plan) => ({ plan, sum: xboxSummary(plan, (f) => pretest.get(plan.xbox, f)) })),
    [plans, pretest],
  );
  const counts = useMemo(() => {
    const c: Record<XBoxState, number> = { not_tested: 0, partial: 0, passed: 0, failed: 0 };
    rows.forEach((r) => c[r.sum.state]++);
    return c;
  }, [rows]);

  const current = rows.find((r) => r.plan.xbox === open);
  if (current) return <XBoxPretest plan={current.plan} pretest={pretest} onBack={() => setOpen(null)} />;

  const q = query.trim().toUpperCase();
  const shown = rows.filter(
    (r) => (filter === "all" || r.sum.state === filter) && (!q || r.plan.xbox.toUpperCase().includes(q)),
  );

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight">
            <Gauge className="h-5 w-5 text-blue-600" /> Pretest
          </h1>
          <p className="mt-1 text-sm text-slate-500" dir="rtl">
            قراءة الباور لكل فرعة من الـ 24 على الـ X-Box. {PASS_MIN} أو أكتر = ناجح.
          </p>
        </div>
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

      {pretest.error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {pretest.error} — run supabase/009_pretest.sql
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(["passed", "failed", "partial", "not_tested"] as XBoxState[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilter(filter === s ? "all" : s)}
            className={`rounded-xl border bg-white p-3 text-right shadow-sm transition ${filter === s ? "border-blue-500 ring-2 ring-blue-500/20" : "border-slate-200"}`}
            dir="rtl"
          >
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              <span className={`h-2 w-2 rounded-full ${STATE[s].dot}`} />
              {STATE[s].label}
            </span>
            <span className="text-2xl font-bold tabular-nums">{counts[s]}</span>
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="X-Box, e.g. X34"
          className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm shadow-sm focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10 focus:outline-none"
        />
      </div>

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map(({ plan, sum }) => (
          <li key={plan.xbox}>
            <button
              type="button"
              onClick={() => setOpen(plan.xbox)}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-blue-300"
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-bold">{plan.xbox}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATE[sum.state].chip}`}>
                  {STATE[sum.state].label}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {plan.hubs.length} hubs · {sum.tested}/{sum.need} fibers
                {sum.failed.length > 0 && <span className="font-semibold text-red-600"> · {sum.failed.length} fail</span>}
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${sum.failed.length ? "bg-red-500" : "bg-emerald-500"}`}
                  style={{ width: `${sum.need ? (100 * sum.tested) / sum.need : 0}%` }}
                />
              </div>
            </button>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="py-8 text-center text-sm text-slate-500">No X-Box matches.</p>}
    </div>
  );
}

function FiberRow({
  xbox,
  fiber,
  drawn,
  pretest,
}: {
  xbox: string;
  fiber: number;
  drawn: boolean; // its hub exists in the drawing (always true for spares)
  pretest: PretestApi;
}) {
  const reading = pretest.get(xbox, fiber);
  const saved = reading?.power ?? null;
  const [text, setText] = useState(saved == null ? "" : String(saved));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // a teammate's reading arrives live
  useEffect(() => setText(saved == null ? "" : String(saved)), [saved]);

  const value = parsePower(text);
  const invalid = Number.isNaN(value);
  const plan = fiberPlan(fiber);

  async function commit() {
    if (invalid || value === saved) return;
    setBusy(true);
    setError(null);
    try {
      await pretest.save(xbox, fiber, value);
    } catch (e) {
      setError((e as { message?: string })?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  const result = saved == null ? null : passes(saved);
  return (
    <li className={`flex items-center gap-3 px-3 py-2 ${drawn ? "" : "opacity-50"}`}>
      <span className="w-9 shrink-0 text-sm font-bold tabular-nums text-slate-700">F{fiber}</span>
      <span className="min-w-0 flex-1 text-xs text-slate-500">
        {plan.spare ? (
          "احتياطي"
        ) : (
          <>
            <span className="font-semibold text-slate-800">H{plan.hub}</span> · {plan.links}
            {!drawn && <span dir="rtl"> · الهاب مش في الرسمة</span>}
          </>
        )}
        {error && <span className="block text-red-600">{error}</span>}
      </span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        inputMode="decimal"
        placeholder="—"
        aria-label={`F${fiber} power`}
        className={`w-20 rounded-lg border px-2 py-1.5 text-center text-sm tabular-nums focus:outline-none focus:ring-4 ${
          invalid
            ? "border-red-400 focus:ring-red-500/10"
            : "border-slate-300 focus:border-blue-400 focus:ring-blue-500/10"
        }`}
      />
      <span className="flex w-16 shrink-0 justify-end">
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
        ) : result === true ? (
          <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> Pass
          </span>
        ) : result === false ? (
          <span className="flex items-center gap-1 text-xs font-semibold text-red-600">
            <XCircle className="h-4 w-4" /> Fail
          </span>
        ) : (
          <CircleDashed className="h-4 w-4 text-slate-300" />
        )}
      </span>
    </li>
  );
}

function shareText(plan: XBoxPlan, pretest: PretestApi): string {
  const sum = xboxSummary(plan, (f) => pretest.get(plan.xbox, f));
  const lines = [`Pretest ${plan.xbox} — ${STATE[sum.state].label}`, `${sum.tested}/${sum.need} فرعة متقاسة`];
  for (let f = 1; f <= FIBERS; f++) {
    const p = pretest.get(plan.xbox, f)?.power;
    if (p == null) continue;
    const fp = fiberPlan(f);
    lines.push(`F${f}${fp.spare ? " (احتياطي)" : ` H${fp.hub} ${fp.links}`}: ${p} ${passes(p) ? "✅" : "❌"}`);
  }
  if (sum.failed.length) lines.push(`ساقط: ${sum.failed.map((f) => `F${f}`).join("، ")}`);
  return lines.join("\n");
}

function XBoxPretest({ plan, pretest, onBack }: { plan: XBoxPlan; pretest: PretestApi; onBack: () => void }) {
  const sum = xboxSummary(plan, (f) => pretest.get(plan.xbox, f));
  const ports = [1, 2, 3, 4];
  const drawn = (hub: number) => plan.hubs.includes(hub);
  const extraHubs = plan.hubs.filter((h) => h > 8);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 shadow-sm hover:bg-slate-50"
          aria-label="Back"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="flex-1">
          <h1 className="text-xl font-bold tracking-tight">Pretest {plan.xbox}</h1>
          <p className="text-xs text-slate-500">
            {plan.hubs.length ? `Hubs in drawing: ${plan.hubs.map((h) => `H${h}`).join(", ")}` : "No hubs in drawing"}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATE[sum.state].chip}`}>
          {STATE[sum.state].label}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center" dir="rtl">
        <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
          <p className="text-xs text-slate-500">متقاس</p>
          <p className="text-lg font-bold tabular-nums">
            {sum.tested}/{sum.need}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
          <p className="text-xs text-slate-500">ساقط</p>
          <p className={`text-lg font-bold tabular-nums ${sum.failed.length ? "text-red-600" : ""}`}>{sum.failed.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
          <p className="text-xs text-slate-500">الحد</p>
          <p className="text-lg font-bold tabular-nums" dir="ltr">≥ {PASS_MIN}</p>
        </div>
      </div>

      {extraHubs.length > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800" dir="rtl">
          الرسمة فيها هاب رقمه أكبر من 8 ({extraHubs.map((h) => `H${h}`).join("، ")}) — مالوش فرعة في الـ X-Box.
        </p>
      )}

      {ports.map((port) => (
        <section key={port} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <header className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2">
            <span className="text-sm font-semibold">Port {port}</span>
            <span className="text-xs text-slate-500">
              H{2 * port - 1} · H{2 * port}
            </span>
          </header>
          <ul className="divide-y divide-slate-100">
            {[4 * port - 3, 4 * port - 2, 4 * port - 1, 4 * port].map((f) => (
              <FiberRow key={f} xbox={plan.xbox} fiber={f} drawn={drawn(fiberPlan(f).hub)} pretest={pretest} />
            ))}
          </ul>
        </section>
      ))}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 bg-slate-50 px-3 py-2 text-sm font-semibold" dir="rtl">
          الاحتياطي (F17 – F24)
        </header>
        <ul className="divide-y divide-slate-100">
          {Array.from({ length: 8 }, (_, i) => 17 + i).map((f) => (
            <FiberRow key={f} xbox={plan.xbox} fiber={f} drawn pretest={pretest} />
          ))}
        </ul>
      </section>

      <a
        href={`https://wa.me/?text=${encodeURIComponent(shareText(plan, pretest))}`}
        target="_blank"
        rel="noreferrer"
        className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
      >
        <Share2 className="h-4 w-4" /> Send on WhatsApp
      </a>
    </div>
  );
}
