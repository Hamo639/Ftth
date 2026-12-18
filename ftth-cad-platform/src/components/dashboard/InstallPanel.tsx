"use client";

import { useMemo } from "react";
import { Cable } from "lucide-react";
import type { Report } from "@/lib/api";
import { xboxNumber } from "@/lib/geo";
import { designLength, type Install, installKey, isInstallable } from "@/lib/installs";

/** Overview card: boxes and cables installed, per X-Box. */
export default function InstallPanel({
  report,
  installs,
  onOpen,
}: {
  report: Report;
  installs: Record<string, Install>;
  onOpen: (x: string) => void;
}) {
  const rows = useMemo(() => {
    const per = new Map<string, { boxes: number; boxIn: number; cableIn: number; problems: number; used: number; design: number }>();
    for (const d of report.map.devices) {
      if (!isInstallable(d) || !/^X\d+$/.test(d.xbox)) continue;
      const r = per.get(d.xbox) ?? { boxes: 0, boxIn: 0, cableIn: 0, problems: 0, used: 0, design: 0 };
      const i = installs[installKey(d)];
      const len = designLength(d) ?? 0;
      r.boxes += 1;
      r.design += len;
      if (i?.status === "installed") r.boxIn += 1;
      if (i?.cableStatus === "installed") {
        r.cableIn += 1;
        r.used += i.cableActual ?? len;
      }
      if (i?.status === "problem" || i?.cableStatus === "problem") r.problems += 1;
      per.set(d.xbox, r);
    }
    return [...per.entries()].sort((a, b) => xboxNumber(a[0]) - xboxNumber(b[0]));
  }, [report.map.devices, installs]);

  const total = rows.reduce(
    (t, [, r]) => ({ boxes: t.boxes + r.boxes, boxIn: t.boxIn + r.boxIn, cableIn: t.cableIn + r.cableIn, used: t.used + r.used, design: t.design + r.design, problems: t.problems + r.problems }),
    { boxes: 0, boxIn: 0, cableIn: 0, used: 0, design: 0, problems: 0 },
  );
  const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
  const Bar = ({ v, color }: { v: number; color: string }) => (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-full min-w-16 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${v}%` }} />
      </div>
      <span className="w-9 text-right text-xs tabular-nums text-slate-600">{v}%</span>
    </div>
  );

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <Cable className="h-4 w-4 text-blue-600" /> Installation
          </h2>
          <p className="text-xs text-slate-500">Boxes and the cables that feed them · click a row to open it</p>
        </div>
        <div className="flex gap-4 text-sm" dir="rtl">
          <span>
            بوكس <b className="tabular-nums">{pct(total.boxIn, total.boxes)}%</b>
          </span>
          <span>
            كابل <b className="tabular-nums">{pct(total.cableIn, total.boxes)}%</b>
          </span>
          <span>
            متر <b className="tabular-nums">{Math.round(total.used).toLocaleString()}</b>
            <span className="text-slate-400"> / {Math.round(total.design).toLocaleString()}</span>
          </span>
          {total.problems > 0 && <span className="font-semibold text-red-600">مشاكل {total.problems}</span>}
        </div>
      </div>
      <div className="grid gap-x-6 gap-y-1 p-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(([x, r]) => (
          <button
            key={x}
            type="button"
            onClick={() => onOpen(x)}
            className="grid grid-cols-[3rem_1fr_1fr] items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50"
          >
            <span className="text-sm font-semibold text-slate-900">
              {x}
              {r.problems > 0 && <span className="ml-1 inline-block h-2 w-2 rounded-full bg-red-500" />}
            </span>
            <Bar v={pct(r.boxIn, r.boxes)} color="bg-emerald-500" />
            <Bar v={pct(r.cableIn, r.boxes)} color="bg-blue-500" />
          </button>
        ))}
      </div>
      <p className="border-t border-slate-100 px-5 py-2 text-[11px] text-slate-500">
        <span className="mr-3 inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> boxes</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-500" /> cables</span>
      </p>
    </section>
  );
}
