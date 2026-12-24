export type Severity = "error" | "warning" | "info";

export interface Issue {
  rule: string;
  severity: Severity;
  message: string;
  handles: string[];
  data: Record<string, unknown>;
  fix: Record<string, unknown> | null;
}

export interface ReportSummary {
  devices: number;
  buildings: number;
  issues: number;
  by_severity: Partial<Record<Severity, number>>;
  by_rule: Record<string, number>;
}

export interface AppliedFix {
  round: number;
  rule: string;
  handles: string[];
  fix: { attrib: string; value: string };
  message: string;
}

export interface AfterFixes {
  rounds: number[];
  fixes: AppliedFix[];
  issues: number;
  by_severity: Partial<Record<Severity, number>>;
  by_rule: Record<string, number>;
}

export interface MapBounds {
  min_x: number;
  min_y: number;
  max_x: number;
  max_y: number;
}

export interface MapZone {
  label: string;
  points: [number, number][];
}

export interface MapBuilding {
  handle: string;
  rmsid: string;
  name: string;
  address: string;
  xbox: string;
  x: number;
  y: number;
  type: string;
  floors: string;
  units_per_floor: string;
  households: string;
  commercial: string;
  pon_users: string;
  served_by?: string[]; // no box on it: the boxes that serve it (FAT boundary), e.g. "X3/H3L3B2"
}

export interface MapDevice {
  handle: string;
  block: string;
  layer: string;
  name: string;
  xbox: string;
  x: number;
  y: number;
  type: string;
  floor: string;
  ports: number;
  cable_length: string;
  kind?: string; // End 1:8 · Sub 50:50 · Sub 70:30 · Closure 5:5 · Closure 7:3 · Hub · X-Box (older reports: absent)
  building: string; // handle of the building the box sits on, "" if none
}

export type CableKind = "feeder" | "qlc" | "single" | "drop" | "duct";

export interface MapCable {
  kind: CableKind;
  points: [number, number][];
}

export interface MapCrs {
  type: "utm";
  zone: number;
  north: boolean;
}

export interface MapData {
  bounds: MapBounds;
  crs: MapCrs;
  zones: MapZone[];
  buildings: MapBuilding[];
  devices: MapDevice[];
  footprints: [number, number][][];
  obstacles: [number, number][][]; // building outlines a walking route goes around
  outline_owner?: string[]; // building handle of each obstacle outline (older saved drawings lack it)
  cables: MapCable[];
}

export interface BomItem {
  group: "Boxes" | "Cables" | "Drawn" | string;
  item: string;
  code?: string; // PRODUCTSPECIFICATION from the drawing
  unit: "pcs" | "m" | string;
  total: number;
  per_x: Record<string, number>;
}

export interface Bom {
  xboxes: string[];
  items: BomItem[];
}

export interface DataCheckItem {
  id: string;
  severity: "ok" | "info" | "warning";
  title: string;
  title_ar: string;
  note_ar: string;
  count: number;
  items: string[];
}

export interface DataCheck {
  boxes_on_map: number;
  by_type: Record<string, number>;
  warnings: number;
  checks: DataCheckItem[];
}

export interface Report {
  source: string;
  summary: ReportSummary;
  issues: Issue[];
  after_fixes: AfterFixes;
  map: MapData;
  bom?: Bom; // drawings saved before materials existed lack it
  check?: DataCheck;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

const gz = async (file: File) =>
  new File([await new Response(file.stream().pipeThrough(new CompressionStream("gzip"))).blob()], file.name, { type: "application/gzip" });

export async function postFile(
  path: string,
  file: File,
  fields: Record<string, string> = {},
  more: Record<string, File> = {}, // other drawings in the same request (compare)
  fileField = "file",
): Promise<Response> {
  const body = new FormData();
  // sent gzipped (the engine unzips it): ~10x less to upload, big LLD drawings included
  body.append(fileField, await gz(file));
  for (const [key, f] of Object.entries(more)) body.append(key, await gz(f));
  for (const [key, value] of Object.entries(fields)) body.append(key, value);

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method: "POST", body });
  } catch {
    throw new Error(
      `Cannot reach the analysis server (${API_URL}). Uploading a new drawing and downloads need it running; saved drawings still open.`,
    );
  }

  if (!res.ok) {
    const detail = await res
      .json()
      .then((d) => d.detail)
      .catch(() => null);
    throw new Error(typeof detail === "string" ? detail : `Server error (${res.status})`);
  }
  return res;
}

export async function analyzeDxf(file: File): Promise<Report> {
  const res = await postFile("/analyze", file);
  return res.json();
}

/** What the download menu can produce. */
export type ExcelKind = "field" | "cores" | "progress" | "dxf" | "bom" | "tracker" | "offline" | "pretest" | "contractor" | "report" | "materials"
  | "sheet-cores" | "sheet-cables" | "sheet-combined" | "sheet-materials";

/** Report / materials sheets come in two styles: "simple" (big numbers, a row per building) and "detailed" (every box). */
export type SheetStyle = "simple" | "detailed";

const DOWNLOAD: Record<ExcelKind, { path: string; suffix: string }> = {
  field: { path: "/export", suffix: "_field.xlsx" },
  cores: { path: "/export-cores", suffix: "_cores.xlsx" },
  dxf: { path: "/export-dxf", suffix: "_simple.dxf" },
  bom: { path: "/export-bom", suffix: "_materials.xlsx" },
  offline: { path: "/export-offline", suffix: "_offline.html" },
  pretest: { path: "/export-pretest", suffix: "_pretest.xlsx" },
  tracker: { path: "/export-tracker", suffix: "_materials_tracker.xlsx" },
  progress: { path: "/export-progress", suffix: "_site_progress.xlsx" },
  contractor: { path: "/export-contractor", suffix: "_report.xlsx" },
  report: { path: "/export-report", suffix: "_report.xlsx" },
  materials: { path: "/export-materials", suffix: "_materials.xlsx" },
  "sheet-cores": { path: "/export-sheet", suffix: "_Cores.xlsx" },
  "sheet-cables": { path: "/export-sheet", suffix: "_Cables.xlsx" },
  "sheet-combined": { path: "/export-sheet", suffix: "_Cores_Cables.xlsx" },
  "sheet-materials": { path: "/export-sheet", suffix: "_Materials.xlsx" },
};

export async function exportExcel(
  file: File,
  cores: Record<string, unknown> = {},
  kind: ExcelKind = "field",
  pretest: Record<string, Record<string, number>> = {}, // X-Box -> fiber -> reading
  installs: Record<string, unknown> = {}, // "X34/H2L1B3" -> box & cable install
  xbox = "", // report / materials: one X-Box ("" = all)
  style: SheetStyle = "simple", // report / materials: easy to read, or every detail
  drawingId: string | null = null, // offline copy: lets the phone app sync this drawing
): Promise<{ blob: Blob; filename: string }> {
  const { path, suffix } = DOWNLOAD[kind];
  const fields: Record<string, string> =
    kind === "dxf" || kind === "bom" || kind === "tracker"
      ? {}
      : kind === "pretest"
        ? { pretest: JSON.stringify(pretest) }
        : kind === "offline"
          ? {
              cores: JSON.stringify(cores),
              pretest: JSON.stringify(pretest),
              installs: JSON.stringify(installs),
              // the phone file links to the installable field app (only when the site runs on https)
              app_url: typeof window !== "undefined" && window.location.protocol === "https:" ? `${window.location.origin}/field/index.html` : "",
              sync: JSON.stringify({
                url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
                key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
                drawing_id: drawingId ?? "",
              }),
            }
          : kind.startsWith("sheet-")
            ? {
                kind: kind.slice(6),
                style,
                xbox,
                cores: JSON.stringify(cores),
                installs: JSON.stringify(installs),
                pretest: JSON.stringify(pretest),
              }
          : kind === "materials"
            ? { installs: JSON.stringify(installs), xbox, style }
          : kind === "contractor" || kind === "report"
            ? { cores: JSON.stringify(cores), installs: JSON.stringify(installs), pretest: JSON.stringify(pretest), xbox, style }
          : kind === "progress"
            ? { cores: JSON.stringify(cores), installs: JSON.stringify(installs) }
          : { cores: JSON.stringify(cores) };
  const res = await postFile(path, file, fields);
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const filename = match ? decodeURIComponent(match[1]) : `${file.name.replace(/\.dxf$/i, "")}${suffix}`;
  return { blob: await res.blob(), filename };
}

/** What the Excel exported from the offline copy / phone app carries (its hidden _sync sheet). */
export interface FieldExcel {
  drawing_key: string;
  title: string;
  exported: string;
  xs: string[];
  buildings: Record<string, { status: string; cores: number | null; floors: number | null; note: string; updated: string }>;
  installs: Record<
    string,
    { status: "installed" | "problem" | null; cableStatus: "installed" | "problem" | null; cableActual: number | null; note: string; updatedAt: string }
  >;
  pretest: Record<string, Record<string, number>>;
  skipped: number;
}

export async function readFieldExcel(file: File): Promise<FieldExcel> {
  const body = new FormData();
  body.append("file", file, file.name);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/import-field`, { method: "POST", body });
  } catch {
    throw new Error(`Cannot reach the analysis server (${API_URL}).`);
  }
  if (!res.ok) {
    const detail = await res
      .json()
      .then((d) => d.detail)
      .catch(() => null);
    throw new Error(typeof detail === "string" ? detail : `Server error (${res.status})`);
  }
  return res.json();
}
