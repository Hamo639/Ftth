import type { Report } from "./api";
import { supabase } from "./supabase";

const BUCKET = "drawings";

export interface SavedDrawing {
  id: string;
  name: string;
  fileKey: string;
  createdAt: string;
  sizeBytes: number | null;
  uploadedBy: string;
  stats: { buildings?: number; boxes?: number; xboxes?: number } | null;
}

const dxfPath = (key: string) => `${key}.dxf.gz`; // gzipped: a 56 MB DXF is ~6 MB, under the 50 MB limit
const oldDxfPath = (key: string) => `${key}.dxf`; // drawings saved before compression
const reportPath = (key: string) => `${key}.json.gz`;

async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).blob();
}

/** The DXF file gzipped, same name: what is stored and what is sent to the engine. */
export async function gzipFile(file: File): Promise<File> {
  const stream = file.stream().pipeThrough(new CompressionStream("gzip"));
  return new File([await new Response(stream).blob()], file.name, { type: "application/gzip" });
}

async function gunzip(blob: Blob): Promise<string> {
  const stream = blob.stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

/** Drawings that were uploaded and analysed, newest first. */
export async function listDrawings(): Promise<SavedDrawing[]> {
  const db = supabase();
  const [rows, people] = await Promise.all([
    db
      .from("drawings")
      .select("id, name, file_key, created_at, size_bytes, uploaded_by, stats")
      .eq("ready", true)
      .order("created_at", { ascending: false }),
    db.from("profiles").select("id, full_name"),
  ]);
  if (rows.error) throw rows.error;
  const names = new Map((people.data ?? []).map((p) => [p.id, p.full_name ?? ""]));
  return rows.data.map((r) => ({
    id: r.id,
    name: r.name,
    fileKey: r.file_key,
    createdAt: r.created_at,
    sizeBytes: r.size_bytes,
    uploadedBy: names.get(r.uploaded_by) || "",
    stats: r.stats,
  }));
}

/** True when this exact file (same fingerprint) is already saved. */
export async function isSaved(fileKey: string): Promise<boolean> {
  const { data, error } = await supabase().from("drawings").select("ready").eq("file_key", fileKey).maybeSingle();
  if (error) throw error;
  return Boolean(data?.ready);
}

/** Keep the DXF and its analysis, so anyone in the team can open it from the list. */
export async function saveDrawing(file: File, fileKey: string, report: Report): Promise<void> {
  const db = supabase();
  const storage = db.storage.from(BUCKET);
  const [dxf, json] = await Promise.all([
    gzipFile(file).then((gz) => storage.upload(dxfPath(fileKey), gz, { upsert: true, contentType: "application/gzip" })),
    gzip(JSON.stringify(report)).then((blob) =>
      storage.upload(reportPath(fileKey), blob, { upsert: true, contentType: "application/gzip" }),
    ),
  ]);
  if (dxf.error) throw dxf.error;
  if (json.error) throw json.error;

  const stats = {
    buildings: report.summary.buildings,
    boxes: report.map.devices.filter((d) => d.block === "FAT_8P").length,
    xboxes: new Set(report.map.zones.map((z) => z.label).filter((l) => l.startsWith("X"))).size,
  };
  const row = { name: file.name, ready: true, size_bytes: file.size, stats };
  const updated = await db.from("drawings").update(row).eq("file_key", fileKey).select("id");
  if (updated.error) throw updated.error;
  if (!updated.data.length) {
    const inserted = await db.from("drawings").insert({ ...row, file_key: fileKey });
    if (inserted.error && inserted.error.code !== "23505") throw inserted.error;
    if (inserted.error) {
      const again = await db.from("drawings").update(row).eq("file_key", fileKey);
      if (again.error) throw again.error;
    }
  }
}

/** The saved analysis: opens instantly, no re-analysis. */
export async function loadReport(d: SavedDrawing): Promise<Report> {
  const { data, error } = await supabase().storage.from(BUCKET).download(reportPath(d.fileKey));
  if (error) throw error;
  const report = JSON.parse(await gunzip(data)) as Report;
  report.source = d.name;
  return report;
}

/** The original DXF, fetched only when an export needs it. */
export async function loadDxf(d: Pick<SavedDrawing, "name" | "fileKey">): Promise<File> {
  const storage = supabase().storage.from(BUCKET);
  const gz = await storage.download(dxfPath(d.fileKey));
  if (!gz.error) {
    const stream = gz.data.stream().pipeThrough(new DecompressionStream("gzip"));
    return new File([await new Response(stream).blob()], d.name, { type: "application/dxf" });
  }
  const { data, error } = await storage.download(oldDxfPath(d.fileKey));
  if (error) throw error;
  return new File([data], d.name, { type: "application/dxf" });
}
