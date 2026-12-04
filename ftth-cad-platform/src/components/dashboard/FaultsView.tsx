"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, MapPin, RotateCcw, Search, Wrench } from "lucide-react";
import type { MapDevice, Report } from "@/lib/api";
import { boxKey, type Fault, FAULT_KINDS, type FaultsApi } from "@/lib/faults";

interface FaultsViewProps {
  report: Report;
  faults: FaultsApi;
  onShowOnMap: (handle: string) => void;
}

const ROLE: Record<string, string> = { FAT_8P: "FAT", Branch_box: "Closure", HUB_BOX_4P: "Hub", X_BOX_8P: "X-Box" };

function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
}

/** Report form: pick the box (by name), what is wrong, and an optional note. */
export function FaultForm({
  devices,
  faults,
  fixedBox,
  onDone,
}: {
  devices: MapDevice[];
  faults: FaultsApi;
  fixedBox?: MapDevice; // when opened from a box on the map
  onDone?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [box, setBox] = useState<MapDevice | null>(fixedBox ?? null);
  const [kind, setKind] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\s+/g, "");
    if (q.length < 2 || box) return [];
    return devices.filter((d) => boxKey(d.xbox, d.name).toLowerCase().includes(q)).slice(0, 8);
  }, [query, devices, box]);

  async function submit() {
    if (!box) return;
    setBusy(true);
    setError(null);
    try {
      await faults.report(boxKey(box.xbox, box.name), kind, text.trim());
      setText("");
      setKind("");
      if (!fixedBox) {
        setBox(null);
        setQuery("");
      }
      onDone?.();
    } catch (e) {
      setError((e as { message?: string })?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {!fixedBox && (
        <div className="relative">
          {box ? (
            <div className="flex items-center justify-between rounded-lg border border-red-300 bg-red-50 px-3 py-2.5">
              <span className="font-semibold text-red-800">
                {boxKey(box.xbox, box.name)} <span className="font-normal text-red-700/70">· {ROLE[box.block] ?? box.block}</span>
              </span>
              <button type="button" onClick={() => setBox(null)} className="text-xs font-medium text-red-700 hover:underline">
                Change
              </button>
            </div>
          ) : (
            <>
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Box number, e.g. H2L1B3 or X34/H2L1B3"
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm shadow-sm focus:border-red-400 focus:ring-4 focus:ring-red-500/10 focus:outline-none"
              />
              {matches.length > 0 && (
                <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                  {matches.map((d) => (
                    <li key={d.handle}>
                      <button
                        type="button"
                        onClick={() => setBox(d)}
                        className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm hover:bg-slate-50"
                      >
                        <span className="font-medium text-slate-900">{boxKey(d.xbox, d.name)}</span>
                        <span className="text-xs text-slate-500">
                          {ROLE[d.block] ?? d.block}
                          {d.floor ? ` · ${d.floor}` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5" dir="rtl">
        {FAULT_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(kind === k ? "" : k)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
              kind === k ? "bg-red-600 text-white" : "bg-red-50 text-red-700 ring-1 ring-red-200 hover:bg-red-100"
            }`}
          >
            {k}
          </button>
        ))}
      </div>

      <textarea
        rows={2}
        dir="auto"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="تفاصيل العطل (اختياري)…"
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-red-400 focus:outline-none"
      />

      {error && <p className="text-xs text-red-600">{error}</p>}

      <button
        type="button"
        disabled={!box || (!kind && !text.trim()) || busy || !faults.ready}
        onClick={submit}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-red-600/20 transition hover:bg-red-700 disabled:opacity-40"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <AlertTriangle className="h-4 w-4" />}
        Report fault
      </button>
    </div>
  );
}

/** One fault, with "fixed" (and an optional note) or "reopen". */
export function FaultCard({
  fault,
  faults,
  building,
  onShowOnMap,
}: {
  fault: Fault;
  faults: FaultsApi;
  building?: string;
  onShowOnMap?: () => void;
}) {
  const [closing, setClosing] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const open = !fault.fixedAt;

  async function setFixed(fixed: boolean) {
    setBusy(true);
    try {
      await faults.setFixed(fault.id, fixed, note.trim());
      setClosing(false);
      setNote("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`rounded-xl border p-3 ${open ? "border-red-200 bg-white" : "border-slate-200 bg-slate-50/60"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold text-slate-900">
            {open ? (
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-600" />
              </span>
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            )}
            {fault.boxKey}
            {building && <span className="text-xs font-normal text-slate-500">· {building}</span>}
          </p>
          {(fault.kind || fault.description) && (
            <p className="mt-1 text-sm text-slate-700" dir="rtl">
              {fault.kind && <span className="font-semibold text-red-700">{fault.kind}</span>}
              {fault.kind && fault.description && " — "}
              {fault.description}
            </p>
          )}
          <p className="mt-1 text-xs text-slate-400">
            Reported {ago(fault.reportedAt)}
            {fault.reportedBy && ` by ${fault.reportedBy}`}
          </p>
          {!open && (
            <p className="mt-1 text-xs text-emerald-700">
              Fixed {ago(fault.fixedAt!)}
              {fault.fixedBy && ` by ${fault.fixedBy}`}
              {fault.fixNote && <span dir="auto"> · {fault.fixNote}</span>}
            </p>
          )}
        </div>
        {onShowOnMap && (
          <button
            type="button"
            onClick={onShowOnMap}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            <MapPin className="h-3.5 w-3.5" /> Map
          </button>
        )}
      </div>

      {open && !closing && (
        <button
          type="button"
          onClick={() => setClosing(true)}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700"
        >
          <Wrench className="h-4 w-4" /> اتصلح · Mark fixed
        </button>
      )}
      {open && closing && (
        <div className="mt-3 space-y-2">
          <input
            autoFocus
            dir="auto"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="اتصلح إزاي؟ (اختياري)"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setClosing(false)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void setFixed(true)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Confirm fixed
            </button>
          </div>
        </div>
      )}
      {!open && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void setFixed(false)}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-700"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reopen
        </button>
      )}
    </div>
  );
}

export default function FaultsView({ report, faults, onShowOnMap }: FaultsViewProps) {
  const [tab, setTab] = useState<"open" | "fixed">("open");
  const devices = useMemo(() => report.map.devices.filter((d) => d.name && d.xbox), [report.map.devices]);
  const byKey = useMemo(() => new Map(devices.map((d) => [boxKey(d.xbox, d.name), d])), [devices]);
  const buildingName = useMemo(() => new Map(report.map.buildings.map((b) => [b.handle, b.rmsid])), [report.map.buildings]);
  const fixed = faults.faults.filter((f) => f.fixedAt);
  const shown = tab === "open" ? faults.open : fixed;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Faults</h1>
        <p className="mt-1 text-sm text-slate-500">
          A reported box blinks red on everyone&apos;s map until it is marked fixed.
        </p>
      </header>

      {faults.error && (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">{faults.error}</p>
      )}

      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        <section className="h-fit rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-semibold text-slate-900">Report a fault</h2>
          <FaultForm devices={devices} faults={faults} />
        </section>

        <section className="space-y-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-sm">
            {(
              [
                ["open", `Open · ${faults.open.length}`],
                ["fixed", `Fixed · ${fixed.length}`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`rounded-md px-4 py-1.5 font-medium transition ${
                  tab === id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {shown.length === 0 && (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-500">
              {tab === "open" ? "No open faults 🎉" : "No fixed faults yet."}
            </p>
          )}
          {shown.map((f) => {
            const d = byKey.get(f.boxKey);
            return (
              <FaultCard
                key={f.id}
                fault={f}
                faults={faults}
                building={d?.building ? buildingName.get(d.building) : undefined}
                onShowOnMap={d ? () => onShowOnMap(d.handle) : undefined}
              />
            );
          })}
        </section>
      </div>
    </div>
  );
}
