"use client";

import { useMemo, useState } from "react";
import { CalendarClock, TrendingUp } from "lucide-react";
import type { Report } from "@/lib/api";
import { type CoreEntry, isOpened, statusOf } from "@/lib/cores";
import { useInk } from "@/lib/ink";

const DONE = "#16a34a";
const FORECAST = "#64748b";
const DAY = 86_400_000;
const WINDOW = 7; // days used for the current rate
const MAX_DAYS = 45; // days shown in the charts

export function dayKey(t: number | string): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

const fmtDay = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Buildings finished per day, the current rate, and when the rest should be done at that rate. */
export function forecast(doneDates: string[], total: number, now = Date.now()) {
  const today = startOfDay(now);
  const perDay = new Map<string, number>();
  for (const d of doneDates) perDay.set(dayKey(d), (perDay.get(dayKey(d)) ?? 0) + 1);
  const recent = doneDates.filter((d) => new Date(d).getTime() >= today - (WINDOW - 1) * DAY).length;
  const rate = recent / WINDOW; // buildings per day
  const remaining = Math.max(0, total - doneDates.length);
  const days = rate > 0 ? Math.ceil(remaining / rate) : null;
  return { perDay, rate, remaining, finish: days === null ? null : today + days * DAY, today };
}

interface Tip {
  x: number;
  y: number;
  text: string;
}

export default function ProgressPanel({ report, entries }: { report: Report; entries: Record<string, CoreEntry> }) {
  const ink = useInk();
  const [tip, setTip] = useState<Tip | null>(null);
  const noCores = report.map.buildings.filter((b) => statusOf(entries[b.rmsid]) === "no_cores").length;
  const total = report.map.buildings.length - noCores; // a building that gets no cores is not work left

  const data = useMemo(() => {
    const dates = report.map.buildings
      .map((b) => entries[b.rmsid])
      .filter((e): e is CoreEntry => Boolean(e && isOpened(statusOf(e)) && e.doneAt))
      .map((e) => e.doneAt!);
    const f = forecast(dates, total);
    const first = dates.length ? startOfDay(Math.min(...dates.map((d) => new Date(d).getTime()))) : f.today;
    const start = Math.max(first, f.today - (MAX_DAYS - 1) * DAY);
    const days: { t: number; n: number; cum: number }[] = [];
    let cum = dates.filter((d) => new Date(d).getTime() < start).length;
    for (let t = start; t <= f.today; t += DAY) {
      const n = f.perDay.get(dayKey(t)) ?? 0;
      cum += n;
      days.push({ t, n, cum });
    }
    return { ...f, days, done: dates.length };
  }, [report.map.buildings, entries, total]);

  const W = 640;
  const H = 150;
  const PAD = { l: 34, r: 10, t: 10, b: 22 };
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;

  // chart 1: buildings finished per day
  const maxN = Math.max(1, ...data.days.map((d) => d.n));
  const bw = iw / data.days.length;
  const barY = (n: number) => PAD.t + ih - (n / maxN) * ih;

  // chart 2: cumulative, with the forecast dashed to 100%
  const end = data.finish && data.finish > data.today ? data.finish : data.today;
  const span = Math.max(DAY, end - data.days[0].t);
  const lx = (t: number) => PAD.l + ((t - data.days[0].t) / span) * iw;
  const ly = (v: number) => PAD.t + ih - (v / Math.max(1, total)) * ih;
  const line = data.days.map((d, i) => `${i ? "L" : "M"}${lx(d.t).toFixed(1)},${ly(d.cum).toFixed(1)}`).join("");
  const last = data.days[data.days.length - 1];

  const show = (e: React.MouseEvent, text: string) => {
    const box = (e.currentTarget.closest("[data-chart]") as HTMLElement).getBoundingClientRect();
    setTip({ x: e.clientX - box.left, y: e.clientY - box.top, text });
  };

  const ticks = (max: number) => [...new Set([0, Math.round(max / 2), max])]; // no repeats when max is 1

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <TrendingUp className="h-4 w-4 text-emerald-600" /> Progress & forecast
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">Buildings finished (done or done with ducts), last {MAX_DAYS} days</p>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:text-right">
          <div>
            <p className="text-xs text-slate-500">Rate (last {WINDOW} days)</p>
            <p className="text-lg font-bold tabular-nums text-slate-900">{data.rate.toFixed(1)}<span className="text-xs font-medium text-slate-400"> / day</span></p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Remaining</p>
            <p className="text-lg font-bold tabular-nums text-slate-900">{data.remaining.toLocaleString()}</p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <p className="flex items-center gap-1 text-xs text-slate-500 sm:justify-end">
              <CalendarClock className="h-3.5 w-3.5" /> Expected finish
            </p>
            <p className="text-lg font-bold text-slate-900">
              {data.remaining === 0 ? "Done 🎉" : data.finish ? new Date(data.finish).toLocaleDateString() : "—"}
            </p>
          </div>
        </div>
      </div>
      {data.remaining > 0 && !data.finish && (
        <p className="mt-2 text-xs text-amber-700" dir="rtl">
          مفيش عماير خلصت آخر {WINDOW} أيام، فمش ممكن نتوقع ميعاد الانتهاء.
        </p>
      )}

      <div data-chart className="relative mt-4 grid gap-6 lg:grid-cols-2" onMouseLeave={() => setTip(null)}>
        <figure>
          <figcaption className="mb-1 text-xs font-medium text-slate-600">Finished per day</figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Buildings finished per day">
            {ticks(maxN).map((v) => (
              <g key={v}>
                <line x1={PAD.l} x2={W - PAD.r} y1={barY(v)} y2={barY(v)} stroke={ink.grid} strokeDasharray={v ? "3 3" : undefined} />
                <text x={PAD.l - 6} y={barY(v) + 3} textAnchor="end" fontSize="10" fill={ink.axis}>{v}</text>
              </g>
            ))}
            {data.days.map((d) => {
              const h = Math.max(0, PAD.t + ih - barY(d.n));
              const x = PAD.l + data.days.indexOf(d) * bw;
              const w = Math.max(1, bw - 2);
              return (
                <g key={d.t}>
                  {h > 0 && (
                    <path
                      d={`M${x + 1},${PAD.t + ih} v${-(h - Math.min(4, h))} q0,${-Math.min(4, h)} ${Math.min(4, w / 2)},${-Math.min(4, h)} h${w - 2 * Math.min(4, w / 2)} q${Math.min(4, w / 2)},0 ${Math.min(4, w / 2)},${Math.min(4, h)} v${h - Math.min(4, h)} z`}
                      fill={DONE}
                    />
                  )}
                  <rect
                    x={x}
                    y={PAD.t}
                    width={bw}
                    height={ih}
                    fill="transparent"
                    onMouseMove={(e) => show(e, `${fmtDay(d.t)}: ${d.n} building${d.n === 1 ? "" : "s"}`)}
                  />
                </g>
              );
            })}
            <text x={PAD.l} y={H - 6} fontSize="10" fill={ink.axis}>{fmtDay(data.days[0].t)}</text>
            <text x={W - PAD.r} y={H - 6} fontSize="10" fill={ink.axis} textAnchor="end">Today</text>
          </svg>
        </figure>

        <figure>
          <figcaption className="mb-1 flex items-center gap-3 text-xs font-medium text-slate-600">
            Total finished
            <span className="inline-flex items-center gap-1 font-normal text-slate-500">
              <svg width="18" height="6"><line x1="0" y1="3" x2="18" y2="3" stroke={DONE} strokeWidth="2" /></svg> actual
            </span>
            <span className="inline-flex items-center gap-1 font-normal text-slate-500">
              <svg width="18" height="6"><line x1="0" y1="3" x2="18" y2="3" stroke={FORECAST} strokeWidth="2" strokeDasharray="4 3" /></svg> forecast
            </span>
          </figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Total buildings finished, with forecast">
            {ticks(total).map((v) => (
              <g key={v}>
                <line x1={PAD.l} x2={W - PAD.r} y1={ly(v)} y2={ly(v)} stroke={ink.grid} strokeDasharray={v ? "3 3" : undefined} />
                <text x={PAD.l - 6} y={ly(v) + 3} textAnchor="end" fontSize="10" fill={ink.axis}>{v.toLocaleString()}</text>
              </g>
            ))}
            {data.finish && data.finish > data.today && (
              <line
                x1={lx(last.t)}
                y1={ly(last.cum)}
                x2={lx(data.finish)}
                y2={ly(total)}
                stroke={FORECAST}
                strokeWidth={2}
                strokeDasharray="5 4"
              />
            )}
            <path d={line} fill="none" stroke={DONE} strokeWidth={2} strokeLinejoin="round" />
            <circle cx={lx(last.t)} cy={ly(last.cum)} r={4} fill={DONE} stroke={ink.surface} strokeWidth={2} />
            <rect
              x={PAD.l}
              y={PAD.t}
              width={iw}
              height={ih}
              fill="transparent"
              onMouseMove={(e) => {
                const svg = e.currentTarget.ownerSVGElement!;
                const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
                const t = data.days[0].t + ((p.x - PAD.l) / iw) * span;
                const d = data.days.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
                show(e, t > data.today + DAY / 2 && data.finish
                  ? `Forecast: all ${total.toLocaleString()} by ${fmtDay(data.finish)}`
                  : `${fmtDay(d.t)}: ${d.cum.toLocaleString()} of ${total.toLocaleString()}`);
              }}
            />
            <text x={PAD.l} y={H - 6} fontSize="10" fill={ink.axis}>{fmtDay(data.days[0].t)}</text>
            <text x={W - PAD.r} y={H - 6} fontSize="10" fill={ink.axis} textAnchor="end">
              {data.finish && data.finish > data.today ? fmtDay(data.finish) : "Today"}
            </text>
          </svg>
        </figure>

        {tip && (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-white shadow-lg dark:text-slate-950"
            style={{ left: tip.x, top: tip.y - 8 }}
          >
            {tip.text}
          </div>
        )}
      </div>
    </section>
  );
}
