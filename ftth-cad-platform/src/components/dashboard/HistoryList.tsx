"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CircleDot,
  Hash,
  History,
  Layers,
  Package,
  RotateCcw,
  StickyNote,
  Wrench,
} from "lucide-react";
import { type Activity, loadActivity } from "@/lib/activity";
import { STATUS, type Status } from "@/lib/cores";

const ICON: Record<string, typeof CircleDot> = {
  status: CircleDot,
  cores: Hash,
  floors: Layers,
  note: StickyNote,
  photo: Camera,
  fault: AlertTriangle,
  fixed: Wrench,
  reopened: RotateCcw,
  install: Package,
};

const INSTALL_AR: Record<string, string> = { installed: "اتركب", problem: "مشكلة", none: "اتلغى" };

function describe(a: Activity): { text: string; color: string } {
  switch (a.action) {
    case "status": {
      const [id, ...why] = a.detail.split(": ");
      const s = STATUS[id as Status];
      return { text: `الحالة: ${s?.ar ?? id}${why.length ? ` (${why.join(": ")})` : ""}`, color: s?.color ?? "var(--color-slate-500)" };
    }
    case "cores":
      return { text: `الكور: ${a.detail}`, color: "var(--color-slate-900)" };
    case "floors":
      return { text: `الأدوار الفعلية: ${a.detail}`, color: "var(--color-slate-900)" };
    case "note":
      return { text: `ملاحظة: ${a.detail}`, color: "var(--color-slate-600)" };
    case "photo":
      return { text: "صورة اتضافت", color: "var(--color-slate-600)" };
    case "fault":
      return { text: `عطل اتبلّغ${a.detail ? `: ${a.detail}` : ""}`, color: "#dc2626" };
    case "fixed":
      return { text: `العطل اتصلح${a.detail ? `: ${a.detail}` : ""}`, color: "#16a34a" };
    case "reopened":
      return { text: "العطل اتفتح تاني", color: "#dc2626" };
    case "install": {
      // "box:installed|cable:installed:45"
      const parts = a.detail.split("|").map((p) => {
        const [what, state, metres] = p.split(":");
        const label = what === "box" ? "البوكس" : "الكابل";
        return `${label} ${INSTALL_AR[state] ?? state}${metres ? ` (${metres} م)` : ""}`;
      });
      const problem = a.detail.includes("problem");
      return { text: parts.join(" · "), color: problem ? "#dc2626" : "#16a34a" };
    }
    default:
      return { text: `${a.action} ${a.detail}`, color: "var(--color-slate-600)" };
  }
}

function when(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

/** Timeline of one building or box. `version` changes when something new was saved, to refresh it. */
export default function HistoryList({
  drawingId,
  type,
  targetKey,
  version,
}: {
  drawingId: string | null;
  type: "building" | "box";
  targetKey: string;
  version?: string | number;
}) {
  const [items, setItems] = useState<Activity[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!drawingId) return;
    let cancelled = false;
    // give the database a moment to write the new line before reading
    const timer = setTimeout(() => {
      loadActivity(drawingId, type, targetKey)
        .then((rows) => !cancelled && setItems(rows))
        .catch((e) => !cancelled && setError(e?.message ?? String(e)));
    }, version ? 1500 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [drawingId, type, targetKey, version]);

  return (
    <div>
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
        <History className="h-3.5 w-3.5" /> History
      </p>
      {!drawingId && <p className="mt-2 text-xs text-slate-400">Connecting…</p>}
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      {items?.length === 0 && <p className="mt-2 text-xs text-slate-400">Nothing recorded yet.</p>}
      {items && items.length > 0 && (
        <ol className="relative mt-3 space-y-3 border-s border-slate-200 ps-4">
          {items.map((a) => {
            const { text, color } = describe(a);
            const Icon = ICON[a.action] ?? CircleDot;
            return (
              <li key={a.id} className="relative">
                <span
                  className="absolute -start-[1.4rem] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-white ring-2"
                  style={{ ["--tw-ring-color" as string]: color, color }}
                >
                  <Icon className="h-2.5 w-2.5" />
                </span>
                <p className="text-sm text-slate-800" dir="rtl">
                  {text}
                </p>
                <p className="text-[11px] text-slate-400">
                  {when(a.at)}
                  {a.actor && (
                    <>
                      {" · "}
                      <bdi>{a.actor}</bdi>
                    </>
                  )}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
