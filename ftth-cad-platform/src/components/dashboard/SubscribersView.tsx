"use client";

import { useMemo, useState } from "react";
import { MapPin, Search } from "lucide-react";
import type { Report } from "@/lib/api";
import { boxKey } from "@/lib/faults";
import { xboxNumber } from "@/lib/geo";
import { PORT_STATUS, PORT_STATUSES, type PortStatus, type PortsApi } from "@/lib/ports";

interface SubscribersViewProps {
  report: Report;
  ports: PortsApi;
  onShowOnMap: (handle: string) => void;
}

function Card({ label, value, sub, color }: { label: string; value: number; sub?: string; color: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="flex items-center gap-2 text-xs font-medium text-slate-500" dir="rtl">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
        {label}
      </p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{value.toLocaleString()}</p>
      {sub && <p className="text-xs text-slate-400">{sub}</p>}
    </div>
  );
}

export default function SubscribersView({ report, ports, onShowOnMap }: SubscribersViewProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PortStatus | "all">("all");
  const fats = useMemo(() => report.map.devices.filter((d) => d.block === "FAT_8P" && d.name), [report.map.devices]);
  const byKey = useMemo(() => new Map(fats.map((d) => [boxKey(d.xbox, d.name), d])), [fats]);
  const buildingName = useMemo(() => new Map(report.map.buildings.map((b) => [b.handle, b.rmsid])), [report.map.buildings]);

  const totals = useMemo(() => {
    const capacity = fats.reduce((n, d) => n + d.ports, 0);
    const by = { free: 0, reserved: 0, active: 0, faulty: 0 };
    for (const p of Object.values(ports.ports)) if (byKey.has(p.boxKey)) by[p.status] += 1;
    const recorded = by.reserved + by.active + by.faulty;
    return { capacity, ...by, free: capacity - recorded };
  }, [fats, ports.ports, byKey]);

  const perX = useMemo(() => {
    const m = new Map<string, { capacity: number; active: number; reserved: number }>();
    for (const d of fats) {
      const r = m.get(d.xbox) ?? { capacity: 0, active: 0, reserved: 0 };
      r.capacity += d.ports;
      m.set(d.xbox, r);
    }
    for (const p of Object.values(ports.ports)) {
      const d = byKey.get(p.boxKey);
      if (!d) continue;
      const r = m.get(d.xbox)!;
      if (p.status === "active") r.active += 1;
      if (p.status === "reserved") r.reserved += 1;
    }
    return [...m.entries()].sort((a, b) => xboxNumber(a[0]) - xboxNumber(b[0]));
  }, [fats, ports.ports, byKey]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(ports.ports)
      .filter((p) => p.status !== "free" || p.customer || p.apartment)
      .filter((p) => filter === "all" || p.status === filter)
      .filter(
        (p) =>
          !q ||
          [p.customer, p.apartment, p.phone, p.ontSerial, p.boxKey, p.note].some((v) => v.toLowerCase().includes(q)),
      )
      .sort((a, b) => a.boxKey.localeCompare(b.boxKey, "en", { numeric: true }) || a.port - b.port)
      .slice(0, 200);
  }, [ports.ports, query, filter]);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Subscribers</h1>
        <p className="mt-1 text-sm text-slate-500">Every FAT port: who is on it, and how many are left free.</p>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card label="شغال" value={totals.active} color={PORT_STATUS.active.color} sub={`of ${totals.capacity.toLocaleString()} ports`} />
        <Card label="محجوز" value={totals.reserved} color={PORT_STATUS.reserved.color} />
        <Card label="فاضي" value={totals.free} color={PORT_STATUS.free.color} />
        <Card label="بايظ" value={totals.faulty} color={PORT_STATUS.faulty.color} />
      </section>

      {ports.error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">{ports.error}</p>}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <section className="space-y-3">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Name, apartment, phone, ONT serial or box"
                dir="auto"
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[{ id: "all" as const, ar: "الكل", color: "" }, ...PORT_STATUSES.filter((s) => s.id !== "free")].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setFilter(s.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                    filter === s.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {s.color && <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />}
                  {s.ar}
                </button>
              ))}
            </div>
          </div>

          {rows.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-500">
              {Object.keys(ports.ports).length
                ? "No subscriber matches."
                : "No ports recorded yet. Open a FAT on the map and tap a port."}
            </p>
          ) : (
            <ul className="space-y-2">
              {rows.map((p) => {
                const d = byKey.get(p.boxKey);
                const st = PORT_STATUS[p.status];
                return (
                  <li key={`${p.boxKey}#${p.port}`} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                    <span
                      className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg text-xs font-bold"
                      style={{ background: st.soft, color: st.text }}
                    >
                      {p.port}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900" dir="auto">
                        {p.customer || p.apartment || st.ar}
                      </p>
                      <p className="truncate text-xs text-slate-500" dir="auto">
                        {p.boxKey}
                        {d?.building && ` · ${buildingName.get(d.building)}`}
                        {p.apartment && p.customer && ` · ${p.apartment}`}
                        {p.phone && ` · ${p.phone}`}
                        {p.ontSerial && ` · ${p.ontSerial}`}
                      </p>
                    </div>
                    {d && (
                      <button
                        type="button"
                        onClick={() => onShowOnMap(d.handle)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                      >
                        <MapPin className="h-3.5 w-3.5" /> Map
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="h-fit overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-900">By X-Box</h2>
          <ul className="divide-y divide-slate-100">
            {perX.map(([x, r]) => {
              const pct = r.capacity ? Math.round((100 * (r.active + r.reserved)) / r.capacity) : 0;
              return (
                <li key={x} className="px-4 py-2.5 text-sm">
                  <div className="flex justify-between">
                    <span className="font-semibold text-slate-900">{x}</span>
                    <span className="tabular-nums text-slate-500">
                      {r.active + r.reserved}/{r.capacity} · {pct}%
                    </span>
                  </div>
                  <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full bg-emerald-500" style={{ width: `${(100 * r.active) / Math.max(r.capacity, 1)}%` }} />
                    <div className="h-full bg-amber-400" style={{ width: `${(100 * r.reserved) / Math.max(r.capacity, 1)}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
