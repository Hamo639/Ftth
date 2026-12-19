import type { FieldExcel } from "./api";
import { type CoreEntry, isOpened, type Status } from "./cores";
import type { Install } from "./installs";
import type { Reading } from "./pretest";
import { supabase } from "./supabase";

/**
 * Taking the Excel exported from the phone (offline copy / field app) into the team database.
 * A record is taken when the website has none, or when the phone's copy was saved later than
 * the website's; anything the website changed after the phone is kept.
 */

type CoreRow = {
  drawing_id: string;
  building_id: string;
  opened: boolean;
  status: Status;
  cores: number | null;
  actual_floors: number | null;
  issues: string[];
  note: string;
};
type InstallRow = {
  drawing_id: string;
  box_key: string;
  status: string | null;
  cable_status: string | null;
  cable_actual: number | null;
  note: string | null;
};
type PretestRow = { drawing_id: string; xbox: string; fiber: number; power: number };

export interface ImportPlan {
  cores: CoreRow[];
  installs: InstallRow[];
  pretest: PretestRow[];
  older: number; // the website already has something newer
  same: number; // nothing changed
  unknown: number; // not in this drawing
  pretestDiffer: number; // a different reading is already on the website (kept)
}

const newer = (phone: string, site: string | undefined) => !site || (Boolean(phone) && phone > site);

export function planImport(
  drawingId: string,
  x: FieldExcel,
  cores: Record<string, CoreEntry>,
  installs: Record<string, Install>,
  readings: Record<string, Reading>,
  known: { buildings: Set<string>; boxes: Set<string> },
): ImportPlan {
  const plan: ImportPlan = { cores: [], installs: [], pretest: [], older: 0, same: 0, unknown: 0, pretestDiffer: 0 };

  for (const [id, e] of Object.entries(x.buildings)) {
    if (!known.buildings.has(id)) {
      plan.unknown++;
      continue;
    }
    const site = cores[id];
    const status = e.status as Status;
    const n = status === "not_started" ? null : status === "no_cores" ? 0 : e.cores;
    if (site && site.status === status && (site.cores ?? null) === n && (site.floors ?? null) === (e.floors ?? null) && (site.note || "") === (e.note || "")) {
      plan.same++;
      continue;
    }
    if (site && !newer(e.updated, site.updated)) {
      plan.older++;
      continue;
    }
    plan.cores.push({
      drawing_id: drawingId,
      building_id: id,
      opened: isOpened(status),
      status,
      cores: n,
      actual_floors: e.floors ?? null,
      issues: status === "blocked" ? (site?.issues ?? []) : [],
      note: e.note || "",
    });
  }

  for (const [key, e] of Object.entries(x.installs)) {
    if (!known.boxes.has(key)) {
      plan.unknown++;
      continue;
    }
    const site = installs[key];
    if (
      site &&
      site.status === e.status &&
      site.cableStatus === e.cableStatus &&
      (site.cableActual ?? null) === (e.cableActual ?? null) &&
      (site.note || "") === (e.note || "")
    ) {
      plan.same++;
      continue;
    }
    if (site && !newer(e.updatedAt, site.updatedAt)) {
      plan.older++;
      continue;
    }
    plan.installs.push({
      drawing_id: drawingId,
      box_key: key,
      status: e.status,
      cable_status: e.cableStatus,
      cable_actual: e.cableActual,
      note: e.note || null,
    });
  }

  for (const [xbox, fibers] of Object.entries(x.pretest)) {
    for (const [f, power] of Object.entries(fibers)) {
      const site = readings[`${xbox}#${f}`];
      if (site?.power === power) plan.same++;
      else if (site?.power != null) plan.pretestDiffer++; // no time on phone readings: the website's stays
      else plan.pretest.push({ drawing_id: drawingId, xbox, fiber: Number(f), power });
    }
  }
  return plan;
}

async function inChunks<T>(rows: T[], send: (part: T[]) => PromiseLike<{ error: { message: string } | null }>) {
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await send(rows.slice(i, i + 200));
    if (error) throw new Error(error.message);
  }
}

export async function applyImport(plan: ImportPlan) {
  const db = supabase();
  await inChunks(plan.cores, (part) => db.from("core_entries").upsert(part));
  await inChunks(plan.installs, (part) => db.from("box_installs").upsert(part, { onConflict: "drawing_id,box_key" }));
  await inChunks(plan.pretest, (part) => db.from("pretest_readings").upsert(part, { onConflict: "drawing_id,xbox,fiber" }));
}
