"use client";

import { useEffect, useState } from "react";
import { Cable, Check, Package } from "lucide-react";
import type { MapDevice } from "@/lib/api";
import {
  designLength,
  INSTALL,
  type Install,
  type InstallPatch,
  type InstallStatus,
  installColor,
} from "@/lib/installs";

const OPTIONS: { id: InstallStatus; label: string }[] = [
  { id: null, label: INSTALL.none.ar },
  { id: "installed", label: INSTALL.installed.ar },
  { id: "problem", label: INSTALL.problem.ar },
];

function Choice({
  value,
  onChange,
}: {
  value: InstallStatus;
  onChange: (v: InstallStatus) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-1.5" dir="rtl">
      {OPTIONS.map((o) => {
        const active = value === o.id;
        const color = o.id ? INSTALL[o.id].color : INSTALL.none.color;
        return (
          <button
            key={o.label}
            type="button"
            onClick={() => onChange(o.id)}
            className={`rounded-lg border px-2 py-2 text-sm font-semibold transition ${
              active ? "text-white shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
            style={active ? { background: color, borderColor: color } : undefined}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** "45" / "٤٥" / "45,5" -> number; "" -> null; otherwise NaN */
function parseMetres(text: string): number | null {
  const t = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[٫,]/g, ".");
  if (!t) return null;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
}

/** Box installed? Cable installed, and how long it really was? */
export default function BoxInstall({
  device: d,
  install,
  onChange,
}: {
  device: MapDevice;
  install: Install | undefined;
  onChange: (patch: InstallPatch) => void;
}) {
  const design = designLength(d);
  const actual = install?.cableActual ?? null;
  const [text, setText] = useState(actual == null ? "" : String(actual));
  useEffect(() => setText(actual == null ? "" : String(actual)), [actual]); // a teammate's change arrives live
  const typed = parseMetres(text);
  const used = actual ?? design;
  const diff = actual != null && design != null ? actual - design : null;

  function commit() {
    if (Number.isNaN(typed) || typed === actual) return;
    onChange({ cableActual: typed, ...(typed != null && !install?.cableStatus ? { cableStatus: "installed" } : {}) });
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <Package className="h-3.5 w-3.5" /> Box {d.kind ? `· ${d.kind}` : ""}
        </p>
        <Choice value={install?.status ?? null} onChange={(v) => onChange({ status: v })} />
      </div>

      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <Cable className="h-3.5 w-3.5" /> Cable to this box · design {design ?? "—"} m
        </p>
        <Choice value={install?.cableStatus ?? null} onChange={(v) => onChange({ cableStatus: v })} />
        <div className="mt-2 flex items-center gap-2" dir="rtl">
          <label className="text-xs text-slate-500" htmlFor={`len-${d.handle}`}>
            الطول الفعلي
          </label>
          <input
            id={`len-${d.handle}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            inputMode="decimal"
            placeholder={design != null ? `${design} (زي الرسمة)` : "متر"}
            className={`w-32 rounded-lg border px-2 py-1.5 text-center text-sm tabular-nums focus:outline-none focus:ring-4 ${
              Number.isNaN(typed)
                ? "border-red-400 focus:ring-red-500/10"
                : "border-slate-300 focus:border-blue-400 focus:ring-blue-500/10"
            }`}
          />
          <span className="text-xs text-slate-500">م</span>
          {diff != null && diff !== 0 && (
            <span className={`text-xs font-semibold ${diff > 0 ? "text-amber-700" : "text-blue-700"}`}>
              {diff > 0 ? `+${diff}` : diff} م عن الرسمة
            </span>
          )}
        </div>
        {install?.cableStatus === "installed" && (
          <p className="mt-1 text-xs text-slate-500" dir="rtl">
            المحسوب: {used ?? "—"} م {actual == null ? "(زي الرسمة)" : ""}
          </p>
        )}
      </div>

      <input
        defaultValue={install?.note ?? ""}
        key={install?.note ?? ""}
        onBlur={(e) => e.target.value !== (install?.note ?? "") && onChange({ note: e.target.value })}
        placeholder="ملاحظة (اختياري)"
        dir="auto"
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10"
      />
      {install?.updatedAt && (
        <p className="text-[11px] text-slate-400">
          {install.updatedBy ? `${install.updatedBy} · ` : ""}
          {new Date(install.updatedAt).toLocaleString()}
        </p>
      )}
    </div>
  );
}

/** Small round mark for lists: colour of the install state. */
export function InstallDot({ install }: { install: Install | undefined }) {
  const c = installColor(install);
  if (install?.status === "installed" && install.cableStatus === "installed") {
    return (
      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full" style={{ background: c ?? undefined }}>
        <Check className="h-3 w-3 text-white" />
      </span>
    );
  }
  return <span className="inline-block h-3 w-3 rounded-full" style={{ background: c ?? "var(--color-slate-300)" }} />;
}
