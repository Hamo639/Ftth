import { useMemo, useState } from "react";
import { MapPin, Search } from "lucide-react";
import type { Report } from "@/lib/api";
import { type CoreEntry, needsCheck, type Patch, STATUSES, type Status, statusOf } from "@/lib/cores";
import { xboxNumber } from "@/lib/geo";
import CoresEditor from "./CoresEditor";

const PAGE = 60;
type Filter = "all" | Status | "check";

interface CoresViewProps {
  report: Report;
  cores: { entries: Record<string, CoreEntry>; update: (rmsid: string, patch: Patch) => void };
  onShowOnMap: (handle: string) => void;
}

export default function CoresView({ report, cores, onShowOnMap }: CoresViewProps) {
  const { map } = report;
  const [x, setX] = useState("all");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);

  const boxes = useMemo(() => {
    const out = new Map<string, { count: number; ports: number }>();
    for (const d of map.devices) {
      if (d.block !== "FAT_8P" || !d.building) continue;
      const r = out.get(d.building) ?? { count: 0, ports: 0 };
      r.count += 1;
      r.ports += d.ports;
      out.set(d.building, r);
    }
    return out;
  }, [map.devices]);

  const xboxes = useMemo(
    () =>
      [...new Set(map.buildings.map((b) => b.xbox).filter((v) => v.startsWith("X")))].sort(
        (a, b) => xboxNumber(a) - xboxNumber(b),
      ),
    [map.buildings],
  );

  const inScope = useMemo(() => {
    const q = query.trim().toLowerCase();
    return map.buildings
      .filter((b) => x === "all" || b.xbox === x)
      .filter((b) => !q || [b.rmsid, b.name, b.address].some((v) => v.toLowerCase().includes(q)));
  }, [map.buildings, x, query]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: inScope.length, check: 0 };
    for (const s of STATUSES) c[s.id] = 0;
    for (const b of inScope) {
      const e = cores.entries[b.rmsid];
      c[statusOf(e)] += 1;
      if (needsCheck(e, b.floors)) c.check += 1;
    }
    return c;
  }, [inScope, cores.entries]);

  const rows = useMemo(
    () =>
      inScope
        .filter((b) => {
          const e = cores.entries[b.rmsid];
          if (filter === "all") return true;
          if (filter === "check") return needsCheck(e, b.floors);
          return statusOf(e) === filter;
        })
        .sort(
          (a, b) => xboxNumber(a.xbox) - xboxNumber(b.xbox) || a.rmsid.localeCompare(b.rmsid, "en", { numeric: true }),
        ),
    [inScope, filter, cores.entries],
  );

  const filters: { id: Filter; label: string; color?: string }[] = [
    { id: "all", label: "All" },
    ...STATUSES.map((s) => ({ id: s.id as Filter, label: s.ar, color: s.color })),
    { id: "check", label: "اتأكد", color: "#ea580c" },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-3">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={x}
            onChange={(e) => {
              setX(e.target.value);
              setLimit(PAGE);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm"
          >
            <option value="all">All X-Boxes</option>
            {xboxes.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(PAGE);
              }}
              placeholder="Search building"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm shadow-sm placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFilter(f.id);
                setLimit(PAGE);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                filter === f.id ? "bg-slate-900 text-white dark:text-slate-950" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {f.color && <span className="h-2 w-2 rounded-full" style={{ background: f.color }} />}
              <span dir="auto">{f.label}</span>
              <span className={`tabular-nums ${filter === f.id ? "text-white/70" : "text-slate-400"}`}>
                {(counts[f.id] ?? 0).toLocaleString()}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* phone: one card per building */}
      <ul className="space-y-2 md:hidden">
        {rows.slice(0, limit).map((b) => {
          const info = boxes.get(b.handle) ?? { count: 0, ports: 0 };
          return (
            <li key={b.handle} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <div className="mb-2.5 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{b.rmsid}</p>
                  <p className="text-xs text-slate-500">
                    {b.xbox} · {b.floors ? `${b.floors} floors` : "floors —"} · {info.count} boxes · {info.ports} ports
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onShowOnMap(b.handle)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700"
                >
                  <MapPin className="h-3.5 w-3.5" /> Map
                </button>
              </div>
              <CoresEditor
                compact
                entry={cores.entries[b.rmsid]}
                designFloors={b.floors}
                ports={info.ports}
                onChange={(patch) => cores.update(b.rmsid, patch)}
              />
            </li>
          );
        })}
      </ul>

      {/* desktop: table */}
      <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">X</th>
              <th className="px-4 py-3">Building</th>
              <th className="px-4 py-3">Floors</th>
              <th className="px-4 py-3">Boxes</th>
              <th className="px-4 py-3">Ports</th>
              <th className="w-[30rem] px-4 py-3">Status · Cores · Actual floors</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.slice(0, limit).map((b) => {
              const info = boxes.get(b.handle) ?? { count: 0, ports: 0 };
              const e = cores.entries[b.rmsid];
              return (
                <tr key={b.handle} className="align-top transition hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-semibold text-slate-900">{b.xbox}</td>
                  <td className="px-4 py-3">
                    <p className="whitespace-nowrap font-medium text-slate-900">{b.rmsid}</p>
                    {e?.note && (
                      <p className="mt-0.5 max-w-56 truncate text-xs text-slate-500" dir="auto" title={e.note}>
                        {e.note}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-700">{b.floors || "—"}</td>
                  <td className="px-4 py-3 tabular-nums text-slate-700">{info.count}</td>
                  <td className="px-4 py-3 tabular-nums text-slate-700">{info.ports}</td>
                  <td className="px-4 py-2">
                    <CoresEditor
                      compact
                      entry={e}
                      designFloors={b.floors}
                      ports={info.ports}
                      onChange={(patch) => cores.update(b.rmsid, patch)}
                    />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onShowOnMap(b.handle)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
                    >
                      <MapPin className="h-3.5 w-3.5" /> Map
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {rows.length === 0 && <p className="py-10 text-center text-sm text-slate-500">No building matches.</p>}
      {rows.length > limit && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => setLimit((n) => n + PAGE)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Show more ({(rows.length - limit).toLocaleString()} left)
          </button>
        </div>
      )}
      <p className="px-1 text-xs text-slate-400">
        Saved for the whole team as you type, and shown live to everyone with this drawing open. Open a building on the
        map for problem reasons, notes and photos.
      </p>
    </div>
  );
}
