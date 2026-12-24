"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  Crosshair,
  Flag,
  Footprints,
  Layers,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import BuildingPhotos from "@/components/dashboard/BuildingPhotos";
import CoresEditor from "@/components/dashboard/CoresEditor";
import { FaultCard, FaultForm } from "@/components/dashboard/FaultsView";
import BoxInstall, { InstallDot } from "@/components/dashboard/BoxInstall";
import HistoryList from "@/components/dashboard/HistoryList";
import { designLength, installColor, installKey, type InstallsApi, isInstallable } from "@/lib/installs";
import { boxKey, type FaultsApi } from "@/lib/faults";
import type { MapBuilding, MapDevice, Report } from "@/lib/api";
import { type CoreEntry, needsCheck, type Patch, STATUS, STATUSES, statusOf } from "@/lib/cores";
import { type Box, type Point, boxAround, boxOf, makeProjector, xboxNumber, zoneColor } from "@/lib/geo";
import { useMyLocation } from "@/lib/location";
import { describeRoute, walkingPath } from "@/lib/route";
import NetworkMap, { CABLE_STYLE, type ColorMode, type LayerState, type Selectable } from "@/components/NetworkMap";

const MAX_RESULTS = 20;
const WALK_SPEED = 1.3; // m/s

type Tab = "details" | "route" | "layers";
interface Stop {
  label: string; // e.g. "X97/H2L4B12" or "A-H_B6632"
  spoken: string; // how the route talks about it
  point: Point; // drawing coordinates
}

interface NetworkExplorerProps {
  report: Report;
  initialX?: string | null;
  focusHandle?: string | null;
  cores: {
    entries: Record<string, CoreEntry>;
    update: (rmsid: string, patch: Patch) => void;
    drawingId?: string | null;
  };
  faults: FaultsApi;
  installs: InstallsApi;
}

function Row({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex justify-between gap-3 py-0.5">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right text-slate-800" dir="auto">
        {value === "" || value === undefined ? "—" : value}
      </dd>
    </div>
  );
}

export default function NetworkExplorer({
  report,
  initialX = null,
  focusHandle = null,
  cores,
  faults,
  installs,
}: NetworkExplorerProps) {
  const { map } = report;
  const project = useMemo(() => makeProjector(map.bounds), [map.bounds]);

  const labels = useMemo(
    () => [...new Set(map.zones.map((z) => z.label))].sort((a, b) => xboxNumber(a) - xboxNumber(b)),
    [map.zones],
  );
  const colors = useMemo(() => Object.fromEntries(labels.map((l, i) => [l, zoneColor(i)])), [labels]);
  const fullView = useMemo(
    () => boxOf(map.zones.flatMap((z) => z.points.map(([x, y]) => project(x, y)))),
    [map.zones, project],
  );
  const viewOfX = useCallback(
    (x: string | null) => {
      if (!x) return fullView;
      const parts = map.zones.filter((z) => z.label === x);
      return parts.length ? boxOf(parts.flatMap((z) => z.points.map(([px, py]) => project(px, py)))) : fullView;
    },
    [map.zones, project, fullView],
  );
  const buildingsByHandle = useMemo(() => new Map(map.buildings.map((b) => [b.handle, b])), [map.buildings]);
  const boxesByBuilding = useMemo(() => {
    const out = new Map<string, MapDevice[]>();
    for (const d of map.devices) {
      if (!d.building || d.block === "X_BOX_8P") continue;
      if (!out.has(d.building)) out.set(d.building, []);
      out.get(d.building)!.push(d);
    }
    for (const list of out.values()) list.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    return out;
  }, [map.devices]);
  const walls = useMemo(
    () => map.obstacles.map((poly) => poly.map(([x, y]) => project(x, y))),
    [map.obstacles, project],
  );

  const initial = useMemo<Selectable | null>(() => {
    if (!focusHandle) return null;
    const building = buildingsByHandle.get(focusHandle);
    if (building) return { kind: "building", item: building };
    const device = map.devices.find((d) => d.handle === focusHandle);
    return device ? { kind: "device", item: device } : null;
  }, [focusHandle, buildingsByHandle, map.devices]);

  const [onlyX, setOnlyX] = useState<string | null>(initialX);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Selectable | null>(initial);
  const [view, setView] = useState<Box>(() =>
    initial ? boxAround(project(initial.item.x, initial.item.y)) : viewOfX(initialX),
  );
  const [tab, setTab] = useState<Tab>("details");
  const [layers, setLayers] = useState<LayerState>({
    zones: true,
    footprints: true,
    cables: false,
    buildings: true,
    boxes: true,
    labels: true,
  });
  const [from, setFrom] = useState<Stop | null>(null);
  const [to, setTo] = useState<Stop | null>(null);
  const [picking, setPicking] = useState<"from" | "to" | null>(null);
  const [colorMode, setColorMode] = useState<ColorMode>("status");
  const [tracking, setTracking] = useState(false);
  const [centerOnMe, setCenterOnMe] = useState(false);
  const { location: me, error: gpsError } = useMyLocation(tracking, map.crs);
  const myStop = useMemo<Stop | null>(
    () => (me ? { label: "My location", spoken: "مكانك", point: me.point } : null),
    [me],
  );
  // how far the GPS fix is from the drawing (0 when on it)
  const offMap = useMemo(() => {
    if (!me) return 0;
    const [x, y] = me.point;
    const b = map.bounds;
    return Math.hypot(Math.max(b.min_x - x, 0, x - b.max_x), Math.max(b.min_y - y, 0, y - b.max_y));
  }, [me, map.bounds]);

  useEffect(() => {
    if (centerOnMe && me && offMap < 1500) {
      setView(boxAround(project(me.point[0], me.point[1])));
      setCenterOnMe(false);
    }
  }, [centerOnMe, me, offMap, project]);

  useEffect(() => {
    if (tracking && myStop && to && !from && offMap < 1500) setFrom(myStop);
  }, [tracking, myStop, to, from, offMap]);

  function locate() {
    if (!tracking) setTracking(true);
    setCenterOnMe(true);
  }
  const panel = useRef<HTMLElement>(null);

  // status colour of every building, and the ones whose cores reach their floors
  const { statusFill, checkHandles, statusCounts } = useMemo(() => {
    const fill: Record<string, string> = {};
    const check = new Set<string>();
    const counts: Record<string, number> = { check: 0 };
    for (const s of STATUSES) counts[s.id] = 0;
    for (const b of map.buildings) {
      const e = cores.entries[b.rmsid];
      const st = statusOf(e);
      if (st !== "not_started") fill[b.handle] = STATUS[st].color;
      const flagged = needsCheck(e, b.floors);
      if (flagged) check.add(b.handle);
      if (onlyX === null || b.xbox === onlyX) {
        counts[st] += 1;
        if (flagged) counts.check += 1;
      }
    }
    return { statusFill: fill, checkHandles: check, statusCounts: counts };
  }, [map.buildings, cores.entries, onlyX]);

  const keyToHandle = useMemo(
    () => new Map(map.devices.filter((d) => d.name).map((d) => [boxKey(d.xbox, d.name), d.handle])),
    [map.devices],
  );
  const faultHandles = useMemo(
    () => new Set(faults.open.map((f) => keyToHandle.get(f.boxKey)).filter((h): h is string => Boolean(h))),
    [faults.open, keyToHandle],
  );
  // box colour on the status map: green = box and cable in, amber = one of them, red = a problem
  const boxFill = useMemo(() => {
    const out: Record<string, string> = {};
    for (const d of map.devices) {
      if (!isInstallable(d)) continue;
      const c = installColor(installs.installs[installKey(d)]);
      if (c) out[d.handle] = c;
    }
    return out;
  }, [map.devices, installs.installs]);

  // on a phone the details panel sits under the map: bring it into view when something is picked
  useEffect(() => {
    if (selected && window.innerWidth < 1280) panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selected]);

  function zoom(factor: number) {
    setView((v) => {
      const w = Math.min(Math.max(v.w * factor, 20), fullView.w * 1.5);
      const k = w / v.w;
      return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - v.h * k) / 2, w, h: v.h * k };
    });
  }

  const { results, total } = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return { results: [] as Selectable[], total: 0 };
    const all: Selectable[] = [
      ...map.buildings
        .filter((b) => [b.rmsid, b.name, b.address].some((v) => v.toLowerCase().includes(q)))
        .map((item) => ({ kind: "building" as const, item })),
      ...map.devices
        .filter((d) => `${d.xbox}/${d.name}`.toLowerCase().includes(q))
        .map((item) => ({ kind: "device" as const, item })),
    ];
    return { results: all.slice(0, MAX_RESULTS), total: all.length };
  }, [query, map]);


  const select = useCallback((s: Selectable) => {
    setSelected(s);
    setTab("details");
  }, []);

  function goTo(s: Selectable) {
    setSelected(s);
    setTab("details");
    setQuery("");
    if (onlyX && s.item.xbox !== onlyX) setOnlyX(null);
    setView(boxAround(project(s.item.x, s.item.y)));
  }

  function chooseX(x: string | null) {
    setOnlyX(x);
    setView(viewOfX(x));
  }

  function stopFor(s: Selectable): Stop {
    if (s.kind === "building") {
      return { label: s.item.rmsid, spoken: `العمارة ${s.item.rmsid}`, point: [s.item.x, s.item.y] };
    }
    const d = s.item;
    const floor = d.floor ? ` (الدور ${d.floor})` : "";
    return { label: `${d.xbox}/${d.name}`, spoken: `البوكس ${d.name}${floor}`, point: [d.x, d.y] };
  }

  const onPick = useCallback(
    (point: Point) => {
      const stop = { label: "Point on the map", spoken: "النقطة اللي اخترتها", point };
      if (picking === "from") setFrom(stop);
      if (picking === "to") setTo(stop);
      setPicking(null);
    },
    [picking],
  );

  const route = useMemo(() => {
    if (!from || !to) return null;
    const a = project(from.point[0], from.point[1]);
    const b = project(to.point[0], to.point[1]);
    const path = walkingPath(walls, a, b);
    if (!path) return { path: null, steps: [], metres: Math.hypot(b[0] - a[0], b[1] - a[1]), found: false };
    const { steps, metres } = describeRoute(path, to.spoken);
    return { path, steps, metres, found: true };
  }, [from, to, walls, project]);

  const boxesOnBuilding = selected?.kind === "building" ? (boxesByBuilding.get(selected.item.handle) ?? []) : [];
  const buildingOfBox =
    selected?.kind === "device" && selected.item.building ? buildingsByHandle.get(selected.item.building) : undefined;

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => chooseX(null)}
          className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition ${
            onlyX === null ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          All X-Boxes
        </button>
        {labels.map((x) => (
          <button
            key={x}
            type="button"
            onClick={() => chooseX(x)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
              onlyX === x ? "bg-slate-800 text-white dark:text-slate-950" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <span className="h-2 w-2 rounded-full" style={{ background: colors[x] }} />
            {x}
          </button>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-3">
          <div className="relative flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search building or box (e.g. B6632, H4L3B1)"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setSelected(null);
                setView(viewOfX(onlyX));
              }}
              title="Fit the map"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-4 w-4" />
              Fit
            </button>

            {results.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-300 bg-white shadow-2xl">
                <p className="px-3 py-2 text-xs text-slate-500">
                  Showing {results.length} of {total}
                </p>
                {results.map((s) => (
                  <button
                    key={s.item.handle}
                    type="button"
                    onClick={() => goTo(s)}
                    className="flex w-full items-center justify-between gap-3 border-t border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-100"
                  >
                    <span className="truncate text-slate-800" dir="auto">
                      {s.kind === "building"
                        ? `${s.item.rmsid} · ${s.item.name} · ${s.item.address}`
                        : `${s.item.xbox}/${s.item.name}`}
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">
                      {s.kind === "building" ? s.item.xbox : s.item.type}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative">
            <NetworkMap
              data={map}
              colors={colors}
              view={view}
              fullView={fullView}
              onViewChange={setView}
              onlyX={onlyX}
              selected={selected}
              onSelect={select}
              layers={layers}
              route={{ from: from?.point ?? null, to: to?.point ?? null, path: route?.path ?? null }}
              picking={picking !== null}
              onPick={onPick}
              colorMode={colorMode}
              statusFill={statusFill}
              checkHandles={checkHandles}
              faultHandles={faultHandles}
              boxFill={boxFill}
              me={me && offMap < 1500 ? me : null}
            />

            <div className="absolute left-3 top-3 inline-flex rounded-lg bg-white/95 p-0.5 text-xs shadow-md ring-1 ring-slate-200 backdrop-blur">
              {(
                [
                  ["status", "Status"],
                  ["xbox", "X-Box"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setColorMode(id)}
                  className={`rounded-md px-3 py-1.5 font-medium transition ${
                    colorMode === id ? "bg-slate-900 text-white dark:text-slate-950" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="absolute right-3 top-3 flex flex-col overflow-hidden rounded-lg bg-white shadow-md ring-1 ring-slate-200">
              <button
                type="button"
                onClick={locate}
                className={`border-b border-slate-200 p-2 transition ${tracking ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}
                title="My location"
              >
                <LocateFixed className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => zoom(1 / 1.6)} className="p-2 text-slate-700 hover:bg-slate-50" title="Zoom in">
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => zoom(1.6)}
                className="border-t border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
                title="Zoom out"
              >
                <Minus className="h-4 w-4" />
              </button>
            </div>

            {colorMode === "status" && (
              <div className="absolute bottom-3 right-3 max-w-[calc(100%-1.5rem)] rounded-xl bg-white/95 px-3 py-2 text-xs shadow-md ring-1 ring-slate-200 backdrop-blur">
                <div className="flex flex-wrap gap-x-3 gap-y-1" dir="rtl">
                  {STATUSES.map((st) => (
                    <span key={st.id} className="inline-flex items-center gap-1.5 text-slate-700">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: st.color }} />
                      {st.ar}
                      <span className="font-semibold tabular-nums text-slate-900">{statusCounts[st.id]}</span>
                    </span>
                  ))}
                  {faults.open.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" />
                      أعطال
                      <span className="tabular-nums">{faults.open.length}</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 text-slate-700">
                    <span className="h-2.5 w-2.5 rounded-sm border-2" style={{ borderColor: "#ea580c" }} />
                    اتأكد
                    <span className="font-semibold tabular-nums text-slate-900">{statusCounts.check}</span>
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-100 pt-1" dir="rtl">
                  <span className="text-slate-500">البوكسات:</span>
                  {[
                    ["#16a34a", "بوكس + كابل", installs.counts.both],
                    ["#f59e0b", "نص", installs.counts.half],
                    ["#dc2626", "مشكلة", installs.counts.problems],
                  ].map(([c, l, n]) => (
                    <span key={l as string} className="inline-flex items-center gap-1.5 text-slate-700">
                      <span className="h-2.5 w-2.5 rotate-45" style={{ background: c as string }} />
                      {l}
                      <span className="font-semibold tabular-nums text-slate-900">{n}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
            {tracking && (gpsError || (me && offMap >= 1500) || !me) && (
              <div className="absolute left-1/2 top-14 w-[min(22rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-xl bg-white/95 px-3 py-2 text-center text-xs shadow-md ring-1 ring-slate-200" dir="rtl">
                {gpsError ? (
                  <span className="text-red-700">{gpsError}</span>
                ) : me ? (
                  <span className="text-amber-800">انت على بعد {(offMap / 1000).toFixed(1)} كم من الرسمة دي.</span>
                ) : (
                  <span className="text-slate-600">بدوّر على مكانك…</span>
                )}
                <button type="button" onClick={() => setTracking(false)} className="mr-2 font-medium text-slate-500 underline">
                  إيقاف
                </button>
              </div>
            )}
            {picking && (
              <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-amber-500 px-4 py-1.5 text-sm font-medium text-white shadow-lg">
                Click on the map to set the {picking === "from" ? "start" : "destination"}
              </div>
            )}
            {colorMode === "xbox" && (
              <p className="absolute bottom-3 left-3 hidden rounded bg-white/90 px-2 py-0.5 text-xs text-slate-500 sm:block">
                Pinch or scroll to zoom in for buildings and boxes · drag to move
              </p>
            )}
          </div>
        </div>

        <aside ref={panel} className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex border-b border-slate-200">
            {(
              [
                ["details", "Details", Building2],
                ["route", "Route", Navigation],
                ["layers", "Layers", Layers],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex flex-1 items-center justify-center gap-2 py-3 text-sm transition ${
                  tab === id ? "border-b-2 border-blue-400 text-blue-700" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>

          <div className="overflow-y-auto p-4 text-sm xl:max-h-[calc(100vh-15rem)]">
            {tab === "details" && !selected && (
              <div className="py-10 text-center text-slate-500">
                <Building2 className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-3">Click a building or a box on the map, or search for one.</p>
              </div>
            )}

            {tab === "details" && selected?.kind === "building" && (
              <BuildingDetails
                key={selected.item.handle}
                building={selected.item}
                drawingId={cores.drawingId ?? null}
                boxes={boxesOnBuilding}
                installs={installs}
                entry={cores.entries[selected.item.rmsid]}
                onCores={(patch) => cores.update(selected.item.rmsid, patch)}
                onBox={(d) => select({ kind: "device", item: d })}
              />
            )}

            {tab === "details" && selected?.kind === "device" && (
              <DeviceDetails
                key={selected.item.handle}
                device={selected.item}
                building={buildingOfBox}
                onBuilding={(b) => select({ kind: "building", item: b })}
                faults={faults}
                installs={installs}
                drawingId={cores.drawingId ?? null}
              />
            )}

            {tab === "details" && selected && (
              <button
                type="button"
                onClick={() => {
                  setTo(stopFor(selected));
                  if (myStop) setFrom(myStop);
                  else locate();
                  setTab("route");
                }}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
              >
                <Navigation className="h-4 w-4" /> امشي لهنا من مكاني
              </button>
            )}

            {tab === "details" && selected && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFrom(stopFor(selected));
                    setTab("route");
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-100 px-2 py-2 text-xs text-emerald-700 ring-1 ring-emerald-500/30 hover:bg-emerald-100"
                >
                  <MapPin className="h-3.5 w-3.5" /> I am here
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTo(stopFor(selected));
                    setTab("route");
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-red-100 px-2 py-2 text-xs text-red-700 ring-1 ring-red-500/30 hover:bg-red-100"
                >
                  <Flag className="h-3.5 w-3.5" /> Go here
                </button>
              </div>
            )}

            {tab === "route" && (
              <div className="space-y-3">
                {(
                  [
                    ["from", "Start (where you stand)", from, setFrom, "bg-emerald-600"],
                    ["to", "Destination", to, setTo, "bg-red-600"],
                  ] as const
                ).map(([key, title, stop, setStop, dot]) => (
                  <div key={key} className="rounded-xl border border-slate-200 p-3">
                    <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-slate-500">
                      <span className={`h-2.5 w-2.5 rounded-full ${dot}`} /> {title}
                    </p>
                    <p className="mt-1 font-medium text-slate-900">{stop?.label ?? "Not set"}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {key === "from" && (
                        <button
                          type="button"
                          onClick={() => (myStop ? setFrom(myStop) : locate())}
                          className="inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
                        >
                          <LocateFixed className="h-3.5 w-3.5" /> My location
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!selected}
                        onClick={() => selected && setStop(stopFor(selected))}
                        className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                      >
                        Use selected
                      </button>
                      <button
                        type="button"
                        onClick={() => setPicking(key)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${
                          picking === key ? "border-amber-400 text-amber-700" : "border-slate-300 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <Crosshair className="h-3.5 w-3.5" /> Pick on map
                      </button>
                      {stop && (
                        <button
                          type="button"
                          onClick={() => setStop(null)}
                          className="ml-auto rounded-md p-1 text-slate-500 hover:text-slate-800"
                          aria-label="Clear"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {route?.found && (
                  <div className="rounded-xl border border-amber-400/40 bg-amber-50 p-4">
                    <div className="flex items-baseline justify-between">
                      <p className="text-2xl font-bold text-amber-800">{Math.round(route.metres)} m</p>
                      <p className="text-sm text-amber-900">
                        ~{Math.max(1, Math.round(route.metres / WALK_SPEED / 60))} min walk
                      </p>
                    </div>
                    <ol className="mt-3 space-y-2" dir="rtl">
                      {route.steps.map((step, i) => (
                        <li key={i} className="flex gap-2 text-amber-900">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-white">
                            {i + 1}
                          </span>
                          <span>{step.text}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                {route && !route.found && (
                  <p className="rounded-xl bg-red-50 p-3 text-red-700" dir="rtl">
                    مالقيتش طريق مشي بين النقطتين (المسافة المستقيمة {Math.round(route.metres)} م).
                  </p>
                )}
                {!route && (
                  <p className="flex gap-2 text-slate-500">
                    <Footprints className="h-4 w-4 shrink-0" />
                    Pick the box you stand at (“I am here”) and the box you want (“Go here”). The route follows the
                    streets between the buildings.
                  </p>
                )}
              </div>
            )}

            {tab === "layers" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  {(
                    [
                      ["zones", "X-Box areas"],
                      ["footprints", "Building outlines"],
                      ["cables", "Cables"],
                      ["buildings", "Buildings"],
                      ["boxes", "Boxes"],
                      ["labels", "Names (when zoomed in)"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-slate-700">
                      <input
                        type="checkbox"
                        checked={layers[key]}
                        onChange={(e) => setLayers((l) => ({ ...l, [key]: e.target.checked }))}
                        className="accent-blue-500"
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <div>
                  <h3 className="text-xs uppercase tracking-wide text-slate-500">Cables</h3>
                  <ul className="mt-2 space-y-1">
                    {Object.values(CABLE_STYLE).map((c) => (
                      <li key={c.label} className="flex items-center gap-2 text-slate-700">
                        <svg width="28" height="8">
                          <line x1="0" y1="4" x2="28" y2="4" stroke={c.stroke} strokeWidth={c.width + 0.5} strokeDasharray={c.dash} />
                        </svg>
                        {c.label}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}

function BuildingDetails({
  building: b,
  drawingId,
  boxes,
  installs,
  entry,
  onCores,
  onBox,
}: {
  building: MapBuilding;
  drawingId: string | null;
  boxes: MapDevice[];
  installs: InstallsApi;
  entry: CoreEntry | undefined;
  onCores: (patch: Patch) => void;
  onBox: (d: MapDevice) => void;
}) {
  const fats = boxes.filter((d) => d.block === "FAT_8P");
  const ports = fats.reduce((n, d) => n + d.ports, 0);
  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">Building · {b.xbox}</p>
          <p className="text-xl font-semibold text-slate-900">{b.rmsid}</p>
        </div>
        {(() => {
          const st = STATUS[statusOf(entry)];
          return (
            <span
              className="mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
              style={{ background: st.soft, color: st.text }}
              dir="rtl"
            >
              <span className="h-2 w-2 rounded-full" style={{ background: st.color }} />
              {st.ar}
            </span>
          );
        })()}
      </div>
      {(b.name || b.address) && (
        <p className="text-xs text-slate-500" dir="auto">
          {[b.name, b.address].filter(Boolean).join(" · ")}
        </p>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[
          [b.floors || "—", "floors"],
          [fats.length, "boxes"],
          [ports, "ports"],
        ].map(([v, l]) => (
          <div key={l} className="rounded-lg bg-slate-100 p-2">
            <p className="text-lg font-bold text-blue-700">{v}</p>
            <p className="text-xs text-slate-500">{l}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 p-3">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Status & cores</p>
        <CoresEditor entry={entry} designFloors={b.floors} ports={ports} onChange={onCores} />
      </div>

      <div className="mt-3 rounded-xl border border-slate-200 p-3">
        <BuildingPhotos drawingId={drawingId} buildingId={b.rmsid} />
      </div>

      <div className="mt-3 rounded-xl border border-slate-200 p-3">
        <HistoryList drawingId={drawingId} type="building" targetKey={b.rmsid} version={entry?.updated} />
      </div>

      {boxes.length > 0 ? (
        <BuildingBoxes boxes={boxes} installs={installs} onBox={onBox} />
      ) : (
        <p className="mt-3 text-slate-500" dir="rtl">
          مفيش بوكس على العمارة دي.
          {b.served_by?.length ? ` بتتخدم من: ${b.served_by.join("، ")}` : ""}
        </p>
      )}
    </div>
  );
}

/** The boxes on a building: install state of box and cable, tick them right here. */
function BuildingBoxes({
  boxes,
  installs,
  onBox,
}: {
  boxes: MapDevice[];
  installs: InstallsApi;
  onBox: (d: MapDevice) => void;
}) {
  const list = boxes.filter(isInstallable);
  const done = list.filter((d) => installs.installs[installKey(d)]?.status === "installed").length;
  const cables = list.filter((d) => installs.installs[installKey(d)]?.cableStatus === "installed").length;
  const tick = (on: boolean) =>
    `rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
      on ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
    }`;
  return (
    <div className="mt-4 rounded-xl border border-slate-200">
      <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 text-xs" dir="rtl">
        <span className="font-semibold text-slate-700">البوكسات على العمارة ({list.length})</span>
        <span className="text-slate-500">
          اتركب {done}/{list.length} · كابل {cables}/{list.length}
        </span>
      </div>
      <ul className="divide-y divide-slate-100">
        {list.map((d) => {
          const k = installKey(d);
          const i = installs.installs[k];
          const design = designLength(d);
          return (
            <li key={d.handle} className="flex items-center gap-2 px-3 py-2 text-xs">
              <InstallDot install={i} />
              <button type="button" onClick={() => onBox(d)} className="min-w-0 flex-1 text-left">
                <span className="font-semibold text-slate-900">{d.name}</span>
                <span className="text-slate-500">
                  {" "}
                  · {d.floor || "—"} · {d.kind ?? d.type.replace("HW-QuickODN-FAT", "FAT")}
                </span>
                <span className="block text-slate-500">
                  cable {design ?? "—"} m
                  {i?.cableActual != null && i.cableActual !== design && (
                    <span className="font-semibold text-amber-700"> → {i.cableActual} m</span>
                  )}
                  {(i?.status === "problem" || i?.cableStatus === "problem") && (
                    <span className="font-semibold text-red-600"> · مشكلة</span>
                  )}
                </span>
              </button>
              <button
                type="button"
                className={tick(i?.status === "installed")}
                onClick={() => installs.update(k, { status: i?.status === "installed" ? null : "installed" })}
              >
                بوكس
              </button>
              <button
                type="button"
                className={tick(i?.cableStatus === "installed")}
                onClick={() => installs.update(k, { cableStatus: i?.cableStatus === "installed" ? null : "installed" })}
              >
                كابل
              </button>
            </li>
          );
        })}
      </ul>
      {installs.error && <p className="px-3 pb-2 text-xs text-red-600">{installs.error}</p>}
    </div>
  );
}

function DeviceDetails({
  device: d,
  building,
  onBuilding,
  faults,
  installs,
  drawingId,
}: {
  device: MapDevice;
  building: MapBuilding | undefined;
  onBuilding: (b: MapBuilding) => void;
  faults: FaultsApi;
  installs: InstallsApi;
  drawingId: string | null;
}) {
  const key = boxKey(d.xbox, d.name);
  const mine = faults.faults.filter((f) => f.boxKey === key);
  const openFaults = mine.filter((f) => !f.fixedAt);
  const [reporting, setReporting] = useState(false);
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-slate-500">Box · {d.xbox}</p>
      <p className="text-xl font-semibold text-slate-900">{d.name}</p>
      <dl className="mt-2">
        <Row label="Type" value={d.type} />
        <Row label="Floor" value={d.floor} />
        <Row label="Ports" value={d.block === "FAT_8P" ? d.ports : ""} />
        <Row label="Cable length (m)" value={d.cable_length} />
      </dl>
      {building && (
        <button
          type="button"
          onClick={() => onBuilding(building)}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 hover:bg-slate-100"
        >
          <Building2 className="h-3.5 w-3.5" /> On building {building.rmsid}
        </button>
      )}

      {isInstallable(d) && (
        <div className="mt-4 rounded-xl border border-slate-200 p-3">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Installation</p>
          <BoxInstall
            device={d}
            install={installs.installs[installKey(d)]}
            onChange={(patch) => installs.update(installKey(d), patch)}
          />
          {installs.error && <p className="mt-2 text-xs text-red-600">{installs.error}</p>}
        </div>
      )}

      <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Faults</p>
        {openFaults.map((f) => (
          <FaultCard key={f.id} fault={f} faults={faults} />
        ))}
        {openFaults.length === 0 && !reporting && (
          <button
            type="button"
            onClick={() => setReporting(true)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-100"
          >
            ⚠ Report a fault on this box
          </button>
        )}
        {reporting && openFaults.length === 0 && (
          <FaultForm devices={[d]} faults={faults} fixedBox={d} onDone={() => setReporting(false)} />
        )}
        {mine.length > openFaults.length && (
          <p className="text-xs text-slate-400">
            {mine.length - openFaults.length} earlier fault{mine.length - openFaults.length > 1 ? "s" : ""} fixed on
            this box.
          </p>
        )}
      </div>

      {isInstallable(d) && (
        <div className="mt-4 border-t border-slate-100 pt-4">
          <BuildingPhotos drawingId={drawingId} buildingId={installKey(d)} />
        </div>
      )}

      <div className="mt-4 border-t border-slate-100 pt-4">
        <HistoryList
          drawingId={drawingId}
          type="box"
          targetKey={key}
          version={`${mine.map((f) => f.fixedAt ?? f.reportedAt).join("|")}|${installs.installs[key]?.updatedAt ?? ""}`}
        />
      </div>
    </div>
  );
}
