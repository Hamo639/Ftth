import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

/** Ready-made fault types, picked with one tap. */
export const FAULT_KINDS = ["مفيش إشارة", "إشارة ضعيفة", "كابل مقطوع", "بوكس مكسور", "بورت بايظ", "مية / رطوبة"];

export interface Fault {
  id: string;
  boxKey: string; // "X34/H2L1B3"
  kind: string;
  description: string;
  reportedBy: string;
  reportedAt: string;
  fixedAt: string | null;
  fixedBy: string;
  fixNote: string;
}

interface Row {
  id: string;
  box_key: string;
  kind: string | null;
  description: string | null;
  reported_by: string | null;
  reported_at: string;
  fixed_at: string | null;
  fixed_by: string | null;
  fix_note: string | null;
}

export const boxKey = (xbox: string, name: string) => `${xbox}/${name}`;

/** Faults of one drawing, shared by the team and updated live. */
export function useFaults(drawingId: string | null | undefined) {
  const [faults, setFaults] = useState<Fault[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});

  const toFault = useCallback(
    (r: Row, people: Record<string, string>): Fault => ({
      id: r.id,
      boxKey: r.box_key,
      kind: r.kind ?? "",
      description: r.description ?? "",
      reportedBy: (r.reported_by && people[r.reported_by]) || "",
      reportedAt: r.reported_at,
      fixedAt: r.fixed_at,
      fixedBy: (r.fixed_by && people[r.fixed_by]) || "",
      fixNote: r.fix_note ?? "",
    }),
    [],
  );

  useEffect(() => {
    if (!drawingId) return;
    const db = supabase();
    let cancelled = false;
    let people: Record<string, string> = {};
    const channel = db.channel(`faults-${drawingId}`);

    (async () => {
      const [p, rows] = await Promise.all([
        db.from("profiles").select("id, full_name"),
        db.from("box_faults").select("*").eq("drawing_id", drawingId).order("reported_at", { ascending: false }),
      ]);
      if (cancelled) return;
      if (rows.error) {
        setError(rows.error.message);
        return;
      }
      people = Object.fromEntries((p.data ?? []).map((x) => [x.id, x.full_name ?? ""]));
      setNames(people);
      setFaults((rows.data as Row[]).map((r) => toFault(r, people)));
      channel
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "box_faults", filter: `drawing_id=eq.${drawingId}` },
          (payload) => {
            const row = payload.new as Row;
            if (!row?.id) return;
            setFaults((list) => {
              const next = list.filter((f) => f.id !== row.id);
              return [toFault(row, people), ...next].sort((a, b) => b.reportedAt.localeCompare(a.reportedAt));
            });
          },
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      void db.removeChannel(channel);
    };
  }, [drawingId, toFault]);

  const report = useCallback(
    async (key: string, kind: string, description: string) => {
      if (!drawingId) throw new Error("The drawing is not connected yet");
      const { data, error: err } = await supabase()
        .from("box_faults")
        .insert({ drawing_id: drawingId, box_key: key, kind, description })
        .select("*")
        .single();
      if (err) throw err;
      setFaults((list) => [toFault(data as Row, names), ...list.filter((f) => f.id !== (data as Row).id)]);
    },
    [drawingId, names, toFault],
  );

  const setFixed = useCallback(
    async (id: string, fixed: boolean, note = "") => {
      const { data: me } = await supabase().auth.getUser();
      const patch = fixed
        ? { fixed_at: new Date().toISOString(), fixed_by: me.user?.id ?? null, fix_note: note || null }
        : { fixed_at: null, fixed_by: null, fix_note: null };
      const { data, error: err } = await supabase().from("box_faults").update(patch).eq("id", id).select("*").single();
      if (err) throw err;
      setFaults((list) => list.map((f) => (f.id === id ? toFault(data as Row, names) : f)));
    },
    [names, toFault],
  );

  const open = faults.filter((f) => !f.fixedAt);
  return { faults, open, report, setFixed, error, ready: Boolean(drawingId) };
}

export type FaultsApi = ReturnType<typeof useFaults>;
