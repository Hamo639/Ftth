import { postFile } from "./api";
import { drawingId } from "./cores";
import { supabase, fileFingerprint } from "./supabase";

/** Compare two versions of a drawing (the engine), settings of a drawing, statement, weekly report. */

export interface DrawingChange {
  kind: string;
  label: string;
  x: string;
  key: string;
  old: string | number | null;
  new: string | number | null;
  affected: boolean;
}
export interface CompareResult {
  boxes: { old: number; new: number };
  buildings: { old: number; new: number };
  count: Record<string, number>;
  affected: number;
  changes: DrawingChange[];
  carry: { boxes: number; boxes_lost: number; buildings: number; buildings_lost: number };
}

export async function compareDrawings(oldFile: File, newFile: File, cores: unknown, installs: unknown): Promise<CompareResult> {
  const res = await postFile("/compare-drawings", oldFile, { cores: JSON.stringify(cores), installs: JSON.stringify(installs) }, { new: newFile }, "old");
  return res.json();
}

export async function compareExcel(oldFile: File, newFile: File, cores: unknown, installs: unknown): Promise<Blob> {
  const res = await postFile("/compare-drawings", oldFile, { cores: JSON.stringify(cores), installs: JSON.stringify(installs), format: "xlsx" }, { new: newFile }, "old");
  return res.blob();
}

/** Copy the site work of this drawing to the new version (only what still exists there; nothing already there is overwritten). */
export async function carryWork(fromId: string, newFile: File, removed: Set<string>): Promise<{ to: string; cores: number; installs: number; pretest: number }> {
  const db = supabase();
  const to = await drawingId(newFile.name, await fileFingerprint(newFile));
  const [c, i, p] = await Promise.all([
    db.from("core_entries").select("building_id, opened, status, cores, actual_floors, issues, note").eq("drawing_id", fromId),
    db.from("box_installs").select("box_key, status, cable_status, cable_actual, note").eq("drawing_id", fromId),
    db.from("pretest_readings").select("xbox, fiber, power, note").eq("drawing_id", fromId),
  ]);
  for (const r of [c, i, p]) if (r.error) throw r.error;
  const cores = (c.data ?? []).filter((r) => !removed.has(r.building_id)).map((r) => ({ ...r, drawing_id: to }));
  const installs = (i.data ?? []).filter((r) => !removed.has(r.box_key)).map((r) => ({ ...r, drawing_id: to }));
  const pretest = (p.data ?? []).map((r) => ({ ...r, drawing_id: to }));
  const put = async (table: string, rows: object[], conflict: string) => {
    for (let k = 0; k < rows.length; k += 300) {
      const r = await db.from(table).upsert(rows.slice(k, k + 300), { onConflict: conflict, ignoreDuplicates: true });
      if (r.error) throw r.error;
    }
  };
  await put("core_entries", cores, "drawing_id,building_id");
  await put("box_installs", installs, "drawing_id,box_key");
  await put("pretest_readings", pretest, "drawing_id,xbox,fiber");
  return { to, cores: cores.length, installs: installs.length, pretest: pretest.length };
}

export interface DrawingSettings {
  prices?: Partial<Record<"building" | "core" | "fat" | "hub" | "closure" | "cable_m", number>>;
  contractors?: Record<string, string>; // "X5" -> contractor name
}

export async function loadSettings(id: string): Promise<DrawingSettings> {
  const { data, error } = await supabase().from("drawing_settings").select("settings").eq("drawing_id", id).maybeSingle();
  if (error) throw error;
  return (data?.settings as DrawingSettings) ?? {};
}

export async function saveSettings(id: string, settings: DrawingSettings): Promise<void> {
  const { error } = await supabase().from("drawing_settings").upsert({ drawing_id: id, settings });
  if (error) throw error;
}

export async function statementExcel(file: File, cores: unknown, installs: unknown, settings: DrawingSettings, from: string, to: string): Promise<Blob> {
  const res = await postFile("/export-statement", file, {
    cores: JSON.stringify(cores),
    installs: JSON.stringify(installs),
    settings: JSON.stringify(settings),
    date_from: from,
    date_to: to,
  });
  return res.blob();
}

export async function weeklyExcel(file: File, cores: unknown, installs: unknown, pretest: unknown): Promise<Blob> {
  const res = await postFile("/export-weekly", file, {
    cores: JSON.stringify(cores),
    installs: JSON.stringify(installs),
    pretest: JSON.stringify(pretest),
  });
  return res.blob();
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
