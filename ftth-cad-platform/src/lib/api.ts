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

async function postFile(path: string, file: File, fields: Record<string, string> = {}): Promise<Response> {
  const body = new FormData();
  body.append("file", file);
  for (const [key, value] of Object.entries(fields)) body.append(key, value);

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method: "POST", body });
  } catch {
    throw new Error("Cannot reach the analysis server. Is it running?");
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
export type ExcelKind = "field" | "cores" | "dxf" | "bom" | "offline" | "pretest";

const DOWNLOAD: Record<ExcelKind, { path: string; suffix: string }> = {
  field: { path: "/export", suffix: "_field.xlsx" },
  cores: { path: "/export-cores", suffix: "_cores.xlsx" },
  dxf: { path: "/export-dxf", suffix: "_simple.dxf" },
  bom: { path: "/export-bom", suffix: "_materials.xlsx" },
  offline: { path: "/export-offline", suffix: "_offline.html" },
  pretest: { path: "/export-pretest", suffix: "_pretest.xlsx" },
};

export async function exportExcel(
  file: File,
  cores: Record<string, unknown> = {},
  kind: ExcelKind = "field",
  pretest: Record<string, Record<string, number>> = {}, // X-Box -> fiber -> reading
): Promise<{ blob: Blob; filename: string }> {
  const { path, suffix } = DOWNLOAD[kind];
  const fields: Record<string, string> =
    kind === "dxf" || kind === "bom"
      ? {}
      : kind === "pretest"
        ? { pretest: JSON.stringify(pretest) }
        : kind === "offline"
          ? { cores: JSON.stringify(cores), pretest: JSON.stringify(pretest) }
          : { cores: JSON.stringify(cores) };
  const res = await postFile(path, file, fields);
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const filename = match ? decodeURIComponent(match[1]) : `${file.name.replace(/\.dxf$/i, "")}${suffix}`;
  return { blob: await res.blob(), filename };
}
