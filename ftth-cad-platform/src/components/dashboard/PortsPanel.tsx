"use client";

import { useState } from "react";
import { PORT_STATUS, PORT_STATUSES, type PortsApi, portsOf } from "@/lib/ports";

const FIELD =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none";

/** Port counts of one box, e.g. "5 شغال · 1 محجوز · 2 فاضي". */
export function usage(api: PortsApi, boxKey: string, count: number) {
  const list = portsOf(api, boxKey, count);
  const by = { free: 0, reserved: 0, active: 0, faulty: 0 };
  for (const p of list) by[p.status] += 1;
  return by;
}

export default function PortsPanel({ api, boxKey, count }: { api: PortsApi; boxKey: string; count: number }) {
  const [open, setOpen] = useState<number | null>(null);
  const list = portsOf(api, boxKey, count);
  const by = usage(api, boxKey, count);
  const current = open !== null ? list[open - 1] : null;
  const set = (patch: Parameters<PortsApi["update"]>[2]) => open !== null && api.update(boxKey, open, patch);

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Ports</p>
        <p className="text-xs text-slate-500" dir="rtl">
          <span className="font-semibold text-emerald-700">{by.active} شغال</span>
          {by.reserved > 0 && <span> · {by.reserved} محجوز</span>}
          {by.faulty > 0 && <span className="text-red-700"> · {by.faulty} بايظ</span>}
          <span> · {by.free} فاضي</span>
        </p>
      </div>

      <div className={`mt-2 grid gap-1.5 ${count > 8 ? "grid-cols-8" : "grid-cols-4"}`}>
        {list.map((p) => {
          const st = PORT_STATUS[p.status];
          const active = open === p.port;
          return (
            <button
              key={p.port}
              type="button"
              onClick={() => setOpen(active ? null : p.port)}
              title={[p.apartment, p.customer].filter(Boolean).join(" · ") || st.label}
              className="flex aspect-square flex-col items-center justify-center rounded-lg border text-center transition"
              style={{
                background: st.soft,
                borderColor: active ? "#2563eb" : st.color + "66",
                boxShadow: active ? "0 0 0 2px #2563eb" : undefined,
              }}
            >
              <span className="text-sm font-bold tabular-nums" style={{ color: st.text }}>
                {p.port}
              </span>
              {count <= 8 && (
                <span className="max-w-full truncate px-0.5 text-[10px] leading-tight text-slate-500" dir="auto">
                  {p.apartment || (p.status === "free" ? "" : st.ar)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {current && (
        <div className="mt-3 space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3">
          <p className="text-sm font-semibold text-slate-900">
            Port {current.port}
            {current.updatedBy && (
              <span className="ml-2 text-xs font-normal text-slate-400">
                {new Date(current.updated).toLocaleDateString()} · <bdi>{current.updatedBy}</bdi>
              </span>
            )}
          </p>
          <div className="grid grid-cols-4 gap-1.5">
            {PORT_STATUSES.map((s) => {
              const on = current.status === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => set({ status: s.id })}
                  className="rounded-lg border px-1 py-2 text-xs font-semibold transition"
                  style={{
                    background: on ? s.soft : "#fff",
                    color: on ? s.text : "#475569",
                    borderColor: on ? s.color : "#e2e8f0",
                  }}
                  dir="rtl"
                >
                  {s.ar}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-medium text-slate-500">
              Apartment
              <input dir="auto" value={current.apartment} onChange={(e) => set({ apartment: e.target.value })} placeholder="مثلاً 3 / شقة 5" className={FIELD} />
            </label>
            <label className="text-xs font-medium text-slate-500">
              Customer
              <input dir="auto" value={current.customer} onChange={(e) => set({ customer: e.target.value })} placeholder="اسم المشترك" className={FIELD} />
            </label>
            <label className="text-xs font-medium text-slate-500">
              Phone
              <input inputMode="tel" value={current.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="01…" className={FIELD} />
            </label>
            <label className="text-xs font-medium text-slate-500">
              ONT serial
              <input value={current.ontSerial} onChange={(e) => set({ ontSerial: e.target.value.toUpperCase() })} placeholder="HWTC…" className={`${FIELD} font-mono`} />
            </label>
          </div>
          <label className="block text-xs font-medium text-slate-500">
            Note
            <input dir="auto" value={current.note} onChange={(e) => set({ note: e.target.value })} className={FIELD} />
          </label>
        </div>
      )}
      {api.error && <p className="mt-2 text-xs text-red-600">{api.error}</p>}
    </div>
  );
}
