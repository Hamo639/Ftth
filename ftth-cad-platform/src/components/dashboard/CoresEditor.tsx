"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import {
  CHECK_TEXT,
  type CoreEntry,
  floorsFor,
  ISSUES,
  needsCheck,
  type Patch,
  STATUS,
  STATUSES,
  type Status,
  statusOf,
} from "@/lib/cores";

interface CoresEditorProps {
  entry: CoreEntry | undefined;
  designFloors: string;
  ports: number;
  onChange: (patch: Patch) => void;
  compact?: boolean; // one row in the cores table
}

function toNumber(value: string): number | null {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const INPUT =
  "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-right text-sm text-slate-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400";

/** Status dropdown with the status colour, for tight places. */
export function StatusSelect({ value, onChange }: { value: Status; onChange: (s: Status) => void }) {
  const s = STATUS[value];
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-2.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full" style={{ background: s.color }} />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as Status)}
        className="w-full appearance-none rounded-lg border py-2 pl-7 pr-7 text-sm font-medium shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/15"
        style={{ background: s.soft, color: s.text, borderColor: s.color + "55" }}
      >
        {STATUSES.map((o) => (
          <option key={o.id} value={o.id}>
            {o.ar}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs" style={{ color: s.text }}>
        ▾
      </span>
    </div>
  );
}

export default function CoresEditor({ entry, designFloors, ports, onChange, compact = false }: CoresEditorProps) {
  const status = statusOf(entry);
  const working = status !== "not_started" && status !== "no_cores";
  const warn = needsCheck(entry, designFloors);
  const overPorts = working && (entry?.cores ?? 0) > ports && ports > 0;
  const [note, setNote] = useState(entry?.note ?? "");

  // follow changes made by others while this panel is open
  useEffect(() => {
    setNote(entry?.note ?? "");
  }, [entry?.note]);

  const numbers = (
    <>
      <label className="block text-xs font-medium text-slate-500">
        Cores opened
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={ports || undefined}
          disabled={!working}
          value={entry?.cores ?? ""}
          placeholder="—"
          onChange={(e) => onChange({ cores: toNumber(e.target.value) })}
          className={`${INPUT} mt-1`}
        />
      </label>
      <label className="block text-xs font-medium text-slate-500">
        Actual floors
        <input
          type="number"
          inputMode="numeric"
          min={0}
          placeholder={designFloors || "—"}
          value={entry?.floors ?? ""}
          onChange={(e) => onChange({ floors: toNumber(e.target.value) })}
          className={`${INPUT} mt-1`}
        />
      </label>
    </>
  );

  const warnings = (
    <>
      {warn && (
        <p className="flex items-center gap-2 rounded-lg bg-orange-50 px-2.5 py-2 text-xs font-medium text-orange-800 ring-1 ring-orange-200" dir="rtl">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {CHECK_TEXT} ({entry?.cores} كور ≥ {floorsFor(entry, designFloors)} أدوار)
        </p>
      )}
      {overPorts && (
        <p className="rounded-lg bg-orange-50 px-2.5 py-2 text-xs text-orange-800 ring-1 ring-orange-200" dir="rtl">
          الكور أكتر من بورتات العمارة ({ports})
        </p>
      )}
    </>
  );

  if (compact) {
    return (
      <div className="space-y-2">
        <div className="grid grid-cols-[minmax(8.5rem,1.4fr)_1fr_1fr] items-end gap-2">
          <StatusSelect value={status} onChange={(s) => onChange({ status: s })} />
          {numbers}
        </div>
        {status === "blocked" && entry?.issues.length ? (
          <p className="text-xs text-red-700" dir="rtl">
            {entry.issues.join(" · ")}
          </p>
        ) : null}
        {warnings}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {STATUSES.map((s) => {
          const active = status === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onChange({ status: s.id })}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                active ? "shadow-sm" : "border-slate-200 bg-white hover:border-slate-300"
              }`}
              style={active ? { background: s.soft, borderColor: s.color, boxShadow: `0 0 0 1px ${s.color}` } : undefined}
            >
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold leading-tight" style={{ color: active ? s.text : "var(--color-slate-900)" }} dir="rtl">
                  {s.ar}
                </span>
                <span className="block text-[11px] text-slate-500">{s.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      {status === "blocked" && (
        <div>
          <p className="mb-2 text-xs font-medium text-slate-500" dir="rtl">
            السبب
          </p>
          <div className="flex flex-wrap gap-1.5" dir="rtl">
            {ISSUES.map((issue) => {
              const on = entry?.issues.includes(issue) ?? false;
              return (
                <button
                  key={issue}
                  type="button"
                  onClick={() =>
                    onChange({
                      issues: on ? (entry?.issues ?? []).filter((i) => i !== issue) : [...(entry?.issues ?? []), issue],
                    })
                  }
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    on ? "bg-red-600 text-white" : "bg-red-50 text-red-700 ring-1 ring-red-200 hover:bg-red-100"
                  }`}
                >
                  {issue}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">{numbers}</div>

      <label className="block text-xs font-medium text-slate-500">
        Note
        <textarea
          rows={2}
          dir="auto"
          value={note}
          placeholder="ملاحظة للفريق…"
          onChange={(e) => {
            setNote(e.target.value);
            onChange({ note: e.target.value });
          }}
          className="mt-1 w-full resize-y rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
        />
      </label>

      {warnings}

      {entry?.updatedBy && (
        <p className="text-xs text-slate-400">
          Last saved by {entry.updatedBy} · {new Date(entry.updated).toLocaleString()}
        </p>
      )}
    </div>
  );
}
