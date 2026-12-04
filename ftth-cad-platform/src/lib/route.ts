/**
 * Walking routes between two points of the drawing.
 *
 * Building outlines are walls; everything else (streets, gaps) is walkable. The area around
 * the two points is drawn onto a small canvas, read back as a grid, and searched with A*.
 * The zig-zag grid path is then straightened and turned into spoken-style steps.
 * Coordinates here are map (SVG) coordinates: x to the right, y down, 1 unit = 1 metre.
 */
import type { Point } from "./geo";

const CELL = 1.5; // metres per grid cell
const MARGIN = 250; // metres searched around the two points
const SNAP_RADIUS = 40; // metres: how far a point may be moved to reach the street
const TURN = 30; // degrees: smaller changes count as "keep straight"
const SHORT = 10; // metres: shorter zig-zags between two longer legs are not worth a step

interface Grid {
  w: number;
  h: number;
  x0: number;
  y0: number;
  blocked: Uint8Array;
}

function buildGrid(walls: Point[][], a: Point, b: Point): Grid {
  const x0 = Math.min(a[0], b[0]) - MARGIN;
  const y0 = Math.min(a[1], b[1]) - MARGIN;
  const w = Math.ceil((Math.abs(a[0] - b[0]) + 2 * MARGIN) / CELL);
  const h = Math.ceil((Math.abs(a[1] - b[1]) + 2 * MARGIN) / CELL);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#000";
  ctx.beginPath();
  for (const poly of walls) {
    poly.forEach(([x, y], i) => {
      const px = (x - x0) / CELL;
      const py = (y - y0) / CELL;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
  }
  ctx.fill("nonzero");
  const data = ctx.getImageData(0, 0, w, h).data;
  const blocked = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) blocked[i] = data[i * 4 + 3] > 100 ? 1 : 0;
  return { w, h, x0, y0, blocked };
}

function nearestFree(g: Grid, cx: number, cy: number): number | null {
  const max = Math.ceil(SNAP_RADIUS / CELL);
  for (let r = 0; r <= max; r++) {
    let best: number | null = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= g.w || y >= g.h || g.blocked[y * g.w + x]) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = y * g.w + x;
        }
      }
    }
    if (best !== null) return best;
  }
  return null;
}

class MinHeap {
  private items: [number, number][] = [];
  push(item: [number, number]) {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): [number, number] | undefined {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length && last) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
  get size() {
    return this.items.length;
  }
}

function astar(g: Grid, start: number, goal: number): number[] | null {
  const n = g.w * g.h;
  const cost = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const gx = goal % g.w;
  const gy = (goal / g.w) | 0;
  const heuristic = (i: number) => {
    const dx = Math.abs((i % g.w) - gx);
    const dy = Math.abs(((i / g.w) | 0) - gy);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  const heap = new MinHeap();
  cost[start] = 0;
  heap.push([heuristic(start), start]);
  const steps = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
  ];
  while (heap.size) {
    const [, cur] = heap.pop()!;
    if (cur === goal) break;
    if (done[cur]) continue;
    done[cur] = 1;
    const cx = cur % g.w;
    const cy = (cur / g.w) | 0;
    for (const [dx, dy, c] of steps) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
      const next = y * g.w + x;
      if (g.blocked[next]) continue;
      if (dx && dy && (g.blocked[cy * g.w + x] || g.blocked[y * g.w + cx])) continue; // no corner cutting
      const nc = cost[cur] + c;
      if (nc < cost[next]) {
        cost[next] = nc;
        came[next] = cur;
        heap.push([nc + heuristic(next), next]);
      }
    }
  }
  if (came[goal] === -1 && goal !== start) return null;
  const path = [goal];
  while (path[path.length - 1] !== start) path.push(came[path[path.length - 1]]);
  return path.reverse();
}

function clearLine(g: Grid, a: Point, b: Point): boolean {
  const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL / 2));
  for (let i = 0; i <= steps; i++) {
    const x = Math.floor((a[0] + ((b[0] - a[0]) * i) / steps - g.x0) / CELL);
    const y = Math.floor((a[1] + ((b[1] - a[1]) * i) / steps - g.y0) / CELL);
    if (g.blocked[y * g.w + x]) return false;
  }
  return true;
}

/** Walking path from a to b around the building outlines, or null if none is found. */
export function walkingPath(walls: Point[][], a: Point, b: Point): Point[] | null {
  const g = buildGrid(walls, a, b);
  const cell = ([x, y]: Point) => [Math.floor((x - g.x0) / CELL), Math.floor((y - g.y0) / CELL)] as const;
  const s = nearestFree(g, ...cell(a));
  const t = nearestFree(g, ...cell(b));
  if (s === null || t === null) return null;
  const cells = astar(g, s, t);
  if (!cells) return null;
  const pts: Point[] = cells.map((i) => [g.x0 + ((i % g.w) + 0.5) * CELL, g.y0 + (((i / g.w) | 0) + 0.5) * CELL]);

  // straighten: jump to the farthest point that is still in plain sight
  const out: Point[] = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !clearLine(g, pts[i], pts[j])) j--;
    out.push(pts[j]);
    i = j;
  }
  return [a, ...out, b];
}

export interface RouteStep {
  text: string;
  metres?: number;
}

const COMPASS = ["الشمال", "الشمال الشرقي", "الشرق", "الجنوب الشرقي", "الجنوب", "الجنوب الغربي", "الغرب", "الشمال الغربي"];

// map coordinates have y pointing down, so north is -y
const heading = (a: Point, b: Point) => ((Math.atan2(b[0] - a[0], a[1] - b[1]) * 180) / Math.PI + 360) % 360;
const turnBetween = (h1: number, h2: number) => ((h2 - h1 + 540) % 360) - 180; // + = right
const round5 = (m: number) => Math.max(5, Math.round(m / 5) * 5);

/** Turn a path into plain steps, ending with which side the destination is on. */
export function describeRoute(path: Point[], destination: string): { steps: RouteStep[]; metres: number } {
  type Leg = { metres: number; heading: number };
  const merge = (input: Leg[]): Leg[] => {
    const out: Leg[] = [];
    for (const leg of input) {
      const last = out[out.length - 1];
      if (last && Math.abs(turnBetween(last.heading, leg.heading)) < TURN) {
        last.heading = last.metres >= leg.metres ? last.heading : leg.heading;
        last.metres += leg.metres;
      } else {
        out.push({ ...leg });
      }
    }
    return out;
  };

  let legs: Leg[] = [];
  for (let i = 1; i < path.length; i++) {
    const metres = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    if (metres >= 0.5) legs.push({ metres, heading: heading(path[i - 1], path[i]) });
  }
  legs = merge(legs);
  // fold short zig-zags in the middle into the leg before them, then merge again
  for (let changed = true; changed && legs.length > 2; ) {
    changed = false;
    for (let i = 1; i < legs.length - 1; i++) {
      if (legs[i].metres < SHORT) {
        legs[i - 1].metres += legs[i].metres;
        legs.splice(i, 1);
        legs = merge(legs);
        changed = true;
        break;
      }
    }
  }
  const total = legs.reduce((n, l) => n + l.metres, 0);
  if (!legs.length) return { steps: [{ text: `أنت عند ${destination}` }], metres: 0 };

  // the short last hop from the street to the box tells us which side it is on
  let side: string | null = null;
  if (legs.length >= 2 && legs[legs.length - 1].metres < 15) {
    const t = turnBetween(legs[legs.length - 2].heading, legs[legs.length - 1].heading);
    side = t > 0 ? "يمينك" : "شمالك";
    legs.pop();
  }

  const steps: RouteStep[] = [];
  const compass = (h: number) => COMPASS[Math.round(h / 45) % 8];

  // a first short hop just gets you out of the building onto the street
  if (legs.length > 1 && legs[0].metres < SHORT) {
    steps.push({ text: "اطلع من العمارة للشارع" });
    legs.shift();
  }

  if (legs.length === 1 && total < 40) {
    const m = round5(legs[0].metres);
    steps.push({
      text: side
        ? `${destination} في العمارة اللي جنبك: امشي ${m} م ناحية ${compass(legs[0].heading)} وهتلاقيه على ${side}`
        : `${destination} قريب منك: ${m} م ناحية ${compass(legs[0].heading)}`,
      metres: legs[0].metres,
    });
    return { steps, metres: total };
  }

  legs.forEach((leg, i) => {
    const m = round5(leg.metres);
    if (i === 0) {
      steps.push({ text: `امشي ${m} م ناحية ${compass(leg.heading)}`, metres: leg.metres });
      return;
    }
    const t = turnBetween(legs[i - 1].heading, leg.heading);
    const turn = Math.abs(t) > 150 ? "ارجع ورا" : t > 0 ? "لف يمين" : "لف شمال";
    steps.push({ text: `${turn} وامشي ${m} م`, metres: leg.metres });
  });
  steps.push({ text: side ? `${destination} هيبقى على ${side}` : `وصلت عند ${destination}` });
  return { steps, metres: total };
}
