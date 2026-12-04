import type { MapBounds } from "./api";

export type Point = [number, number];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

// CAD: Y goes up. SVG: Y goes down. So we flip Y around max_y.
export function makeProjector(b: MapBounds) {
  return (x: number, y: number): Point => [x - b.min_x, b.max_y - y];
}

export function boxOf(points: Point[], padding = 20): Box {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX - padding,
    y: minY - padding,
    w: Math.max(...xs) - minX + padding * 2,
    h: Math.max(...ys) - minY + padding * 2,
  };
}

export function boxAround([cx, cy]: Point, half = 60): Box {
  return { x: cx - half, y: cy - half, w: half * 2, h: half * 2 };
}

// Golden angle (~137.5°) spreads hues so neighbouring indexes look different.
export function zoneColor(index: number): string {
  return `hsl(${Math.round((index * 137.508) % 360)} 72% 45%)`;
}

export function xboxNumber(label: string): number {
  const m = /^X(\d+)$/.exec(label);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

/** Marker radius for a view width, rounded to half-steps so panning does not redraw every layer. */
export function markerRadius(viewWidth: number): number {
  const r = Math.max(viewWidth / 250, 0.6);
  return Math.pow(2, Math.round(Math.log2(r) * 2) / 2);
}

/** UTM (WGS84) to latitude / longitude in degrees. Checked against pyproj to the millimetre. */
export function utmToLatLon(x: number, y: number, zone: number, north = true): [number, number] {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const k0 = 0.9996;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const xx = x - 500000.0;
  const yy = north ? y : y - 10000000.0;
  const mu = yy / k0 / (a * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const n1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2);
  const t1 = Math.tan(p1) ** 2;
  const c1 = ep2 * Math.cos(p1) ** 2;
  const r1 = (a * (1 - e2)) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5;
  const d = xx / (n1 * k0);
  const lat =
    p1 -
    ((n1 * Math.tan(p1)) / r1) *
      (d ** 2 / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * ep2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * ep2 - 3 * c1 ** 2) * d ** 6) / 720);
  const lon =
    (d -
      ((1 + 2 * t1 + c1) * d ** 3) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * ep2 + 24 * t1 ** 2) * d ** 5) / 120) /
    Math.cos(p1);
  return [(lat * 180) / Math.PI, (zone - 1) * 6 - 180 + 3 + (lon * 180) / Math.PI];
}

/**
 * Latitude / longitude (WGS84, from the phone GPS) to UTM in the drawing's zone.
 * The zone is forced to the drawing's, so a point just over a zone border still lands on the map.
 */
export function latLonToUtm(lat: number, lon: number, zone: number, north = true): [number, number] {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const k0 = 0.9996;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const phi = (lat * Math.PI) / 180;
  const lam = (lon * Math.PI) / 180;
  const lam0 = (((zone - 1) * 6 - 180 + 3) * Math.PI) / 180;
  const n = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  const t = Math.tan(phi) ** 2;
  const c = ep2 * Math.cos(phi) ** 2;
  const A = Math.cos(phi) * (lam - lam0);
  const m =
    a *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi));
  const x =
    k0 * n * (A + ((1 - t + c) * A ** 3) / 6 + ((5 - 18 * t + t ** 2 + 72 * c - 58 * ep2) * A ** 5) / 120) + 500000;
  let y =
    k0 *
    (m +
      n *
        Math.tan(phi) *
        (A ** 2 / 2 +
          ((5 - t + 9 * c + 4 * c ** 2) * A ** 4) / 24 +
          ((61 - 58 * t + t ** 2 + 600 * c - 330 * ep2) * A ** 6) / 720));
  if (!north) y += 10000000;
  return [x, y];
}

/** Bearing in degrees from north, clockwise (drawing coordinates: y points north). */
export function bearing(from: Point, to: Point): number {
  const deg = (Math.atan2(to[0] - from[0], to[1] - from[1]) * 180) / Math.PI;
  return (deg + 360) % 360;
}

const COMPASS_AR = ["شمال", "شمال شرق", "شرق", "جنوب شرق", "جنوب", "جنوب غرب", "غرب", "شمال غرب"];

export function compassArabic(deg: number): string {
  return COMPASS_AR[Math.round(deg / 45) % 8];
}

export function pointInPolygon([x, y]: Point, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function centroid(points: [number, number][]): Point {
  const n = points.length || 1;
  return [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[1], 0) / n];
}
