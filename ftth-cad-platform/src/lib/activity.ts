import { supabase } from "./supabase";

export interface Activity {
  id: number;
  action: string; // status | cores | floors | note | photo | fault | fixed | reopened
  detail: string;
  actor: string;
  at: string;
}

let people: Promise<Record<string, string>> | null = null;
function names() {
  people ??= Promise.resolve(
    supabase()
      .from("profiles")
      .select("id, full_name")
      .then(({ data }) => Object.fromEntries((data ?? []).map((p) => [p.id, p.full_name ?? ""]))),
  );
  return people;
}

/** History of one building or box, newest first (written by database triggers). */
export async function loadActivity(drawingId: string, type: "building" | "box", key: string, limit = 30): Promise<Activity[]> {
  const [who, rows] = await Promise.all([
    names(),
    supabase()
      .from("activity_log")
      .select("id, action, detail, actor, at")
      .eq("drawing_id", drawingId)
      .eq("target_type", type)
      .eq("target_key", key)
      .order("at", { ascending: false })
      .limit(limit),
  ]);
  if (rows.error) throw rows.error;
  return rows.data.map((r) => ({
    id: r.id,
    action: r.action,
    detail: r.detail ?? "",
    actor: (r.actor && who[r.actor]) || "",
    at: r.at,
  }));
}
