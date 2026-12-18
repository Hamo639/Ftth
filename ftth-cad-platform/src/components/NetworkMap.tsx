"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import type { CableKind, MapBuilding, MapData, MapDevice } from "@/lib/api";
import { useInk } from "@/lib/ink";
import { type Box, type Point, centroid, makeProjector, markerRadius, pointInPolygon } from "@/lib/geo";

export type Selectable =
  | { kind: "building"; item: MapBuilding }
  | { kind: "device"; item: MapDevice };

export interface LayerState {
  zones: boolean;
  footprints: boolean;
  cables: boolean;
  buildings: boolean;
  boxes: boolean;
  labels: boolean;
}

export type ColorMode = "status" | "xbox";

export interface RoutePoints {
  from: Point | null; // drawing coordinates
  to: Point | null;
  path: Point[] | null; // map coordinates (already projected)
}

interface NetworkMapProps {
  data: MapData;
  colors: Record<string, string>;
  view: Box;
  fullView: Box;
  onViewChange: (view: Box) => void;
  onlyX: string | null;
  selected: Selectable | null;
  onSelect: (s: Selectable) => void;
  layers: LayerState;
  route: RoutePoints;
  picking: boolean;
  onPick: (point: Point) => void;
  colorMode: ColorMode;
  statusFill: Record<string, string>; // building handle -> status colour
  checkHandles: Set<string>; // buildings to double-check (cores >= floors)
  faultHandles: Set<string>; // boxes with an open fault: they blink red
  boxFill?: Record<string, string>; // box handle -> install colour (status mode)
  me?: { point: Point; accuracy: number } | null; // GPS position, drawing coordinates
}

const NOT_STARTED = "#94a3b8";
const NO_FILL: Record<string, string> = {};
const isXboxBlock = (block: string) => block === "X_BOX_8P";
const CHECK = "#ea580c";

/** Darker version of a #rrggbb colour, for outlines. */
function darker(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(v * 0.7);
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

const FALLBACK = "#94a3b8";
const DRAW_ORDER: Record<string, number> = { FAT_8P: 0, Branch_box: 1, HUB_BOX_4P: 2, X_BOX_8P: 3 };
export const CABLE_STYLE: Record<CableKind, { stroke: string; width: number; dash?: string; label: string }> = {
  feeder: { stroke: "#db2777", width: 2.5, label: "Feeder (ADSS / ABF)" },
  qlc: { stroke: "#d97706", width: 2, label: "QLC 4-core" },
  single: { stroke: "#0891b2", width: 1, label: "Single-core" },
  drop: { stroke: "#65a30d", width: 1, dash: "3 2", label: "Drop" },
  duct: { stroke: "#64748b", width: 1, dash: "6 3", label: "Duct" },
};
const LABEL_ZOOM = 260; // building ids appear when the visible width is below this many metres
const BOX_LABEL_ZOOM = 130; // box names only when zoomed in further
const DETAIL_ZOOM = 900; // show building dots and boxes below this width; above it the map stays simple

interface StaticLayersProps {
  data: MapData;
  colors: Record<string, string>;
  onlyX: string | null;
  areaOf: { cables: (string | null)[]; footprints: (string | null)[] };
  layers: LayerState;
  r: number;
  detail: boolean;
  project: (x: number, y: number) => Point;
  onSelect: (s: Selectable) => void;
  colorMode: ColorMode;
  statusFill: Record<string, string>;
  checkHandles: Set<string>;
  boxFill: Record<string, string>;
}

/** Everything that does not move when you pan: memoised so dragging stays smooth. */
const StaticLayers = memo(function StaticLayers({
  data,
  colors,
  onlyX,
  areaOf,
  layers,
  r,
  detail,
  project,
  onSelect,
  colorMode,
  statusFill,
  checkHandles,
  boxFill,
}: StaticLayersProps) {
  const ink = useInk();
  const byStatus = colorMode === "status" && !!data.outline_owner;
  const path = (pts: [number, number][]) =>
    pts.map(([x, y], i) => `${i ? "L" : "M"}${project(x, y).join(",")}`).join("");

  const shown = (xbox: string | null) => onlyX === null || xbox === onlyX;
  const devices = useMemo(
    () =>
      data.devices
        .filter((d) => onlyX === null || d.xbox === onlyX)
        .filter((d) => detail || d.block === "X_BOX_8P")
        .sort((a, b) => (DRAW_ORDER[a.block] ?? 0) - (DRAW_ORDER[b.block] ?? 0)),
    [data.devices, onlyX, detail],
  );
  // building outlines grouped by X-Box, each group filled with its X-Box colour
  const outlineGroups = useMemo(() => {
    const groups = new Map<string, number[]>();
    data.footprints.forEach((_, i) => {
      const label = areaOf.footprints[i] ?? "";
      if (onlyX !== null && label !== onlyX) return;
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label)!.push(i);
    });
    return [...groups.entries()];
  }, [data.footprints, areaOf.footprints, onlyX]);

  const buildingXbox = useMemo(() => new Map(data.buildings.map((b) => [b.handle, b.xbox])), [data.buildings]);
  const outlined = useMemo(() => new Set(data.outline_owner ?? []), [data.outline_owner]);
  // building outlines grouped by status colour, plus the ones to double-check
  const statusGroups = useMemo(() => {
    if (!byStatus) return { groups: [] as [string, string][], check: "" };
    const groups = new Map<string, string[]>();
    const check: string[] = [];
    data.obstacles.forEach((pts, i) => {
      const owner = data.outline_owner![i];
      if (onlyX !== null && buildingXbox.get(owner) !== onlyX) return;
      const color = statusFill[owner] ?? NOT_STARTED;
      const d = path(pts) + "Z";
      if (!groups.has(color)) groups.set(color, []);
      groups.get(color)!.push(d);
      if (checkHandles.has(owner)) check.push(d);
    });
    return { groups: [...groups.entries()].map(([c, ds]) => [c, ds.join("")] as [string, string]), check: check.join("") };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byStatus, data.obstacles, data.outline_owner, onlyX, buildingXbox, statusFill, checkHandles, project]);

  return (
    <>
      {layers.footprints && byStatus && (
        <>
          <path
            d={outlineGroups.flatMap(([, idx]) => idx.map((i) => path(data.footprints[i]) + "Z")).join("")}
            fill={ink.ground}
            stroke={ink.edge}
            strokeWidth={0.5}
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
          {statusGroups.groups.map(([color, d]) => (
            <path
              key={color}
              d={d}
              fill={color}
              fillOpacity={color === NOT_STARTED ? 0.35 : 0.78}
              stroke={darker(color)}
              strokeWidth={0.7}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          ))}
          {statusGroups.check && (
            <path
              d={statusGroups.check}
              fill="none"
              stroke={CHECK}
              strokeWidth={2.5}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          )}
        </>
      )}

      {layers.footprints &&
        !byStatus &&
        outlineGroups.map(([label, idx]) => {
          const color = colors[label] ?? FALLBACK;
          return (
            <path
              key={label || "none"}
              d={idx.map((i) => path(data.footprints[i]) + "Z").join("")}
              fill={color}
              fillOpacity={0.32}
              stroke={color}
              strokeOpacity={0.75}
              strokeWidth={0.6}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          );
        })}

      {layers.zones &&
        data.zones.map((z, i) => {
          if (!shown(z.label)) return null;
          return (
            <polygon
              key={`${z.label}-${i}`}
              points={z.points.map(([x, y]) => project(x, y).join(",")).join(" ")}
              fill={colors[z.label] ?? FALLBACK}
              fillOpacity={byStatus ? 0.03 : 0.1}
              stroke={colors[z.label] ?? FALLBACK}
              strokeOpacity={0.9}
              strokeWidth={1.6}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          );
        })}

      {layers.cables &&
        (Object.keys(CABLE_STYLE) as CableKind[]).map((kind) => {
          const style = CABLE_STYLE[kind];
          const d = data.cables
            .filter((c, i) => c.kind === kind && shown(areaOf.cables[i]))
            .map((c) => path(c.points))
            .join("");
          return d ? (
            <path
              key={kind}
              d={d}
              fill="none"
              stroke={style.stroke}
              strokeWidth={style.width}
              strokeDasharray={style.dash}
              strokeOpacity={0.85}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          ) : null;
        })}

      {layers.buildings &&
        data.buildings.map((b) => {
          if (!shown(b.xbox)) return null;
          // simple view: no dots; status view keeps dots for buildings without an outline
          if (!detail && !(byStatus && !outlined.has(b.handle))) return null;
          const [cx, cy] = project(b.x, b.y);
          const fill = byStatus ? (statusFill[b.handle] ?? NOT_STARTED) : ink.surface;
          return (
            <circle
              key={b.handle}
              cx={cx}
              cy={cy}
              r={r * (byStatus ? 1.3 : 1.1)}
              fill={fill}
              fillOpacity={1}
              stroke={byStatus ? (checkHandles.has(b.handle) ? CHECK : ink.surface) : (colors[b.xbox] ?? FALLBACK)}
              strokeWidth={byStatus && checkHandles.has(b.handle) ? 3 : 2}
              vectorEffect="non-scaling-stroke"
              className="cursor-pointer"
              onClick={() => onSelect({ kind: "building", item: b })}
            >
              <title>{`${b.rmsid} · ${b.name} · ${b.xbox}`}</title>
            </circle>
          );
        })}

      {layers.boxes &&
        devices.map((d) => {
          const [cx, cy] = project(d.x, d.y);
          // status map: boxes are grey until the box or its cable is installed (green / amber / red)
          const installed =
            colorMode === "status" && !isXboxBlock(d.block) ? (boxFill[d.handle] ?? NOT_STARTED) : undefined;
          const color = installed ?? colors[d.xbox] ?? FALLBACK;
          const isXbox = d.block === "X_BOX_8P";
          const size = isXbox ? r * 4 : d.block === "HUB_BOX_4P" ? r * 2.4 : r * 1.4;
          return (
            <g
              key={d.handle}
              className="cursor-pointer"
              onClick={() => onSelect({ kind: "device", item: d })}
            >
              <rect
                x={cx - size / 2}
                y={cy - size / 2}
                width={size}
                height={size}
                fill={isXbox ? ink.surface : color}
                stroke={isXbox ? color : ink.surface}
                strokeWidth={isXbox ? 2.5 : 1}
                rx={isXbox ? size * 0.18 : 0}
                vectorEffect="non-scaling-stroke"
                transform={d.block === "FAT_8P" ? `rotate(45 ${cx} ${cy})` : undefined}
              />
              {isXbox && (
                <text
                  x={cx}
                  y={cy - size}
                  fontSize={r * 5}
                  textAnchor="middle"
                  fill={color}
                  fontWeight="bold"
                  paintOrder="stroke"
                  stroke={ink.surface}
                  strokeWidth={r * 1.2}
                >
                  {d.name}
                </text>
              )}
              <title>{`${d.xbox}/${d.name} · ${d.type}`}</title>
            </g>
          );
        })}
    </>
  );
});

function NetworkMap({
  data,
  colors,
  view,
  fullView,
  onViewChange,
  onlyX,
  selected,
  onSelect,
  layers,
  route,
  picking,
  onPick,
  colorMode,
  statusFill,
  checkHandles,
  boxFill = NO_FILL,
  faultHandles,
  me = null,
}: NetworkMapProps) {
  const ink = useInk();
  const project = useMemo(() => makeProjector(data.bounds), [data.bounds]);

  // Which X-Box area each cable and outline lies in, so one X-Box can be shown alone.
  const areaOf = useMemo(() => {
    const zoneOf = (p: Point) => data.zones.find((z) => pointInPolygon(p, z.points))?.label ?? null;
    return {
      cables: data.cables.map((c) => zoneOf(centroid(c.points))),
      footprints: data.footprints.map((f) => zoneOf(centroid(f))),
    };
  }, [data.zones, data.cables, data.footprints]);
  const svgRef = useRef<SVGSVGElement>(null);
  const viewRef = useRef(view);
  const drag = useRef<{ x: number; y: number; view: Box; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  // fingers on the map (touch): two fingers pinch-zoom around their middle
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; mid: Point; view: Box } | null>(null);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const r = markerRadius(view.w);
  const detail = view.w < DETAIL_ZOOM;

  function toSvg(clientX: number, clientY: number): Point | null {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  }

  // Wheel zoom needs a non-passive listener so the page does not scroll at the same time.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const p = toSvg(e.clientX, e.clientY);
      if (!p) return;
      const v = viewRef.current;
      const factor = e.deltaY > 0 ? 1.2 : 1 / 1.2;
      const w = Math.min(Math.max(v.w * factor, 20), fullView.w * 1.5);
      const k = w / v.w;
      onViewChange({ x: p[0] - (p[0] - v.x) * k, y: p[1] - (p[1] - v.y) * k, w, h: v.h * k });
    }
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [fullView.w, onViewChange]);

  function handleSelect(s: Selectable) {
    if (justDragged.current || picking) return;
    onSelect(s);
  }

  const labels = useMemo(() => {
    if (!layers.labels || view.w > LABEL_ZOOM) return [];
    const inView = (x: number, y: number) =>
      x >= view.x && x <= view.x + view.w && y >= view.y && y <= view.y + view.h;
    const out: { key: string; x: number; y: number; text: string; color: string }[] = [];
    for (const d of view.w < BOX_LABEL_ZOOM ? data.devices : []) {
      if (d.block === "X_BOX_8P" || (onlyX && d.xbox !== onlyX)) continue;
      const [x, y] = project(d.x, d.y);
      if (inView(x, y)) out.push({ key: d.handle, x, y, text: d.name, color: ink.label });
    }
    for (const b of data.buildings) {
      if (onlyX && b.xbox !== onlyX) continue;
      const [x, y] = project(b.x, b.y);
      if (inView(x, y)) out.push({ key: b.handle, x, y, text: b.rmsid, color: ink.idLabel });
    }
    return out;
  }, [layers.labels, view, data.devices, data.buildings, project, onlyX, ink]);

  const faulty = useMemo(
    () => data.devices.filter((d) => faultHandles.has(d.handle)).map((d) => ({ d, p: project(d.x, d.y) })),
    [data.devices, faultHandles, project],
  );
  const from = route.from ? project(route.from[0], route.from[1]) : null;
  const to = route.to ? project(route.to[0], route.to[1]) : null;

  return (
    <svg
      ref={svgRef}
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      className={`h-[62vh] min-h-[320px] w-full select-none xl:h-[calc(100vh-13rem)] xl:min-h-[440px] rounded-2xl border border-slate-200 bg-white shadow-sm ${
        picking ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"
      }`}
      style={{ touchAction: "none" }}
      onPointerDown={(e) => {
        fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (fingers.current.size === 2) {
          const [a, b] = [...fingers.current.values()];
          const mid = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
          if (mid) pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid, view };
          drag.current = null;
          justDragged.current = true;
          return;
        }
        drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
      }}
      onPointerMove={(e) => {
        if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const p = pinch.current;
        if (p && fingers.current.size >= 2) {
          const [a, b] = [...fingers.current.values()];
          const k = p.dist / (Math.hypot(a.x - b.x, a.y - b.y) || 1);
          const w = Math.min(Math.max(p.view.w * k, 20), fullView.w * 1.5);
          const f = w / p.view.w;
          onViewChange({
            x: p.mid[0] - (p.mid[0] - p.view.x) * f,
            y: p.mid[1] - (p.mid[1] - p.view.y) * f,
            w,
            h: p.view.h * f,
          });
          return;
        }
        const d = drag.current;
        const m = svgRef.current?.getScreenCTM();
        if (!d || !m) return;
        const dx = (e.clientX - d.x) / m.a;
        const dy = (e.clientY - d.y) / m.d;
        if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 6) d.moved = true;
        if (d.moved) onViewChange({ ...d.view, x: d.view.x - dx, y: d.view.y - dy });
      }}
      onPointerUp={(e) => {
        fingers.current.delete(e.pointerId);
        if (pinch.current) {
          if (fingers.current.size < 2) pinch.current = null;
          setTimeout(() => (justDragged.current = false), 0);
          return;
        }
        const d = drag.current;
        drag.current = null;
        justDragged.current = !!d?.moved;
        setTimeout(() => (justDragged.current = false), 0);
        if (d && !d.moved && picking) {
          const p = toSvg(e.clientX, e.clientY);
          if (p) onPick([p[0] + data.bounds.min_x, data.bounds.max_y - p[1]]);
        }
      }}
      onPointerCancel={(e) => {
        fingers.current.delete(e.pointerId);
        if (fingers.current.size < 2) pinch.current = null;
        drag.current = null;
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") drag.current = null;
      }}
    >
      <StaticLayers
        data={data}
        colors={colors}
        onlyX={onlyX}
        areaOf={areaOf}
        layers={layers}
        r={r}
        detail={detail}
        project={project}
        onSelect={handleSelect}
        colorMode={colorMode}
        statusFill={statusFill}
        checkHandles={checkHandles}
        boxFill={boxFill}
      />

      {/* open faults: a red ring that grows and fades, over a blinking red box, at every zoom */}
      {faulty.map(({ d, p: [cx, cy] }) => {
        const size = Math.max(r * 3, view.w / 75);
        return (
          <g key={`fault-${d.handle}`} className="cursor-pointer" onClick={() => handleSelect({ kind: "device", item: d })}>
            <circle cx={cx} cy={cy} r={size} fill="none" stroke="#dc2626" strokeWidth={3} vectorEffect="non-scaling-stroke">
              <animate attributeName="r" values={`${size};${size * 3}`} dur="1.4s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.9;0" dur="1.4s" repeatCount="indefinite" />
            </circle>
            <circle cx={cx} cy={cy} r={size} fill="#dc2626" stroke={ink.surface} strokeWidth={2} vectorEffect="non-scaling-stroke">
              <animate attributeName="opacity" values="1;0.25;1" dur="1s" repeatCount="indefinite" />
            </circle>
            <title>{`${d.xbox}/${d.name} · fault`}</title>
          </g>
        );
      })}

      {/* my GPS position: accuracy circle + blue dot */}
      {me &&
        (() => {
          const [cx, cy] = project(me.point[0], me.point[1]);
          const dot = Math.max(r * 1.6, view.w / 200);
          return (
            <g pointerEvents="none">
              <circle cx={cx} cy={cy} r={Math.max(me.accuracy, dot)} fill="#3b82f6" fillOpacity={0.12} stroke="#3b82f6" strokeOpacity={0.4} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <circle cx={cx} cy={cy} r={dot} fill="none" stroke="#2563eb" strokeWidth={2} vectorEffect="non-scaling-stroke">
                <animate attributeName="r" values={`${dot};${dot * 2.6}`} dur="2s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.8;0" dur="2s" repeatCount="indefinite" />
              </circle>
              <circle cx={cx} cy={cy} r={dot} fill="#2563eb" stroke={ink.surface} strokeWidth={3} vectorEffect="non-scaling-stroke" />
            </g>
          );
        })()}

      {labels.map((l) => (
        <text
          key={l.key}
          x={l.x + r * 1.6}
          y={l.y - r * 1.2}
          fontSize={r * 2.4}
          fill={l.color}
          paintOrder="stroke"
          stroke={ink.surface}
          strokeWidth={r * 0.8}
          fontWeight={500}
          pointerEvents="none"
        >
          {l.text}
        </text>
      ))}

      {route.path && route.path.length > 1 && (
        <>
          <polyline
            points={route.path.map((p) => p.join(",")).join(" ")}
            fill="none"
            stroke={ink.surface}
            strokeWidth={9}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
          <polyline
            points={route.path.map((p) => p.join(",")).join(" ")}
            fill="none"
            stroke="#2563eb"
            strokeWidth={5}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        </>
      )}
      {from && <circle cx={from[0]} cy={from[1]} r={r * 2.2} fill="#16a34a" stroke={ink.surface} strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
      {to && <circle cx={to[0]} cy={to[1]} r={r * 2.2} fill="#dc2626" stroke={ink.surface} strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" />}

      {selected &&
        (() => {
          const [cx, cy] = project(selected.item.x, selected.item.y);
          return (
            <circle
              cx={cx}
              cy={cy}
              r={r * 4}
              fill="none"
              stroke={ink.text}
              strokeWidth={2.5}
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
              className="animate-pulse"
            />
          );
        })()}
    </svg>
  );
}

export default memo(NetworkMap);
