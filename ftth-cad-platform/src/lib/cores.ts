import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

/** Where a building stands on site. "done" and "duct" both count as cores opened. */
export type Status = "not_started" | "in_progress" | "done" | "duct" | "no_cores" | "blocked";

/** Pale background + readable text for a status colour; follows light / dark mode (see globals.css). */
const tones = (color: string) => ({
  soft: `color-mix(in oklab, ${color} 16%, var(--surface))`,
  text: `color-mix(in oklab, ${color} 72%, var(--ink))`,
});

export const STATUSES: { id: Status; label: string; ar: string; color: string; soft: string; text: string }[] = [
  { id: "not_started", label: "Not started", ar: "لسه", color: "#94a3b8", ...tones("#94a3b8") },
  { id: "in_progress", label: "In progress", ar: "شغالة", color: "#f59e0b", ...tones("#f59e0b") },
  { id: "done", label: "Done", ar: "خلصت", color: "#16a34a", ...tones("#16a34a") },
  { id: "duct", label: "Done · ducts", ar: "خلصت بمواسير", color: "#2563eb", ...tones("#2563eb") },
  { id: "no_cores", label: "No cores", ar: "لا يتم فتح كور", color: "#7c3aed", ...tones("#7c3aed") },
  { id: "blocked", label: "Problem", ar: "مشكلة", color: "#dc2626", ...tones("#dc2626") },
];
export const STATUS = Object.fromEntries(STATUSES.map((s) => [s.id, s])) as Record<Status, (typeof STATUSES)[number]>;

/** Ready-made reasons for a problem building, picked with one tap. */
export const ISSUES = [
  "مقفولة",
  "السكان رافضين",
  "محتاجة تصريح",
  "محتاجة سلم",
  "مفيش مواسير",
  "البوكس مش متركب",
  "العنوان غلط",
];

/** What the field team recorded for one building. */
export interface CoreEntry {
  opened: boolean; // kept in step with status, used by the Excel sheets
  status: Status;
  cores: number | null;
  floors: number | null; // actual floors, only when they differ from the design
  issues: string[];
  note: string;
  doneAt?: string | null; // when it was finished (done / done with ducts), set by the database
  updated: string;
  updatedBy?: string; // name of the engineer who saved it last
}

export type Patch = Partial<Pick<CoreEntry, "status" | "cores" | "floors" | "issues" | "note">>;

const EMPTY: CoreEntry = { opened: false, status: "not_started", cores: null, floors: null, issues: [], note: "", updated: "" };

export function statusOf(entry: CoreEntry | undefined): Status {
  return entry?.status ?? "not_started";
}

export function isOpened(status: Status): boolean {
  return status === "done" || status === "duct";
}

/** Nothing left to do on this building: cores opened, or it gets none at all. */
export function isClosed(status: Status): boolean {
  return isOpened(status) || status === "no_cores";
}

export const CHECK_TEXT = "تأكد من هذا الـ building id";
const SAVE_DELAY = 700; // ms: wait until typing stops before saving

/** Floors to compare with: what was typed on site, otherwise the design floors. */
export function floorsFor(entry: CoreEntry | undefined, designFloors: string): number {
  if (entry?.floors && entry.floors > 0) return entry.floors;
  const n = Number.parseInt(designFloors, 10);
  return Number.isFinite(n) ? n : 0;
}

export function needsCheck(entry: CoreEntry | undefined, designFloors: string): boolean {
  if (!entry || !entry.cores || entry.status === "not_started") return false;
  const floors = floorsFor(entry, designFloors);
  return floors > 0 && entry.cores >= floors;
}

interface Row {
  building_id: string;
  opened: boolean;
  status: Status | null;
  cores: number | null;
  actual_floors: number | null;
  issues: string[] | null;
  note: string | null;
  done_at?: string | null;
  updated_at: string;
  updated_by: string | null;
}

export type SyncState = "loading" | "live" | "saving" | "error";

/** Find the drawing by its fingerprint, or register it the first time anyone opens it. */
export async function drawingId(name: string, fileKey: string): Promise<string> {
  const db = supabase();
  const found = await db.from("drawings").select("id").eq("file_key", fileKey).maybeSingle();
  if (found.error) throw found.error;
  if (found.data) return found.data.id;
  const made = await db.from("drawings").insert({ name, file_key: fileKey }).select("id").single();
  if (!made.error) return made.data.id;
  if (made.error.code !== "23505") throw made.error; // someone else registered it at the same moment
  const again = await db.from("drawings").select("id").eq("file_key", fileKey).single();
  if (again.error) throw again.error;
  return again.data.id;
}

/** Cores per building, shared by the whole team through Supabase and updated live. */
export function useCores(name: string, fileKey: string) {
  const [entries, setEntriesState] = useState<Record<string, CoreEntry>>({});
  const entriesRef = useRef<Record<string, CoreEntry>>({});
  const setEntries = useCallback(
    (next: (prev: Record<string, CoreEntry>) => Record<string, CoreEntry>) => {
      entriesRef.current = next(entriesRef.current);
      setEntriesState(entriesRef.current);
    },
    [],
  );
  const [state, setState] = useState<SyncState>("loading");
  const [error, setError] = useState<string | null>(null);
  const [drawingIdState, setDrawingId] = useState<string | null>(null);
  const idRef = useRef<string | null>(null);
  const names = useRef<Record<string, string>>({});
  const pending = useRef<Record<string, { patch: Patch; timer: ReturnType<typeof setTimeout> }>>({});

  const toEntry = useCallback(
    (row: Row): CoreEntry => ({
      opened: row.opened,
      status: row.status ?? (row.opened ? "done" : "not_started"), // rows saved before statuses existed
      cores: row.cores,
      floors: row.actual_floors,
      issues: row.issues ?? [],
      note: row.note ?? "",
      doneAt: row.done_at ?? (row.status === "done" || row.status === "duct" ? row.updated_at : null),
      updated: row.updated_at,
      updatedBy: row.updated_by ? names.current[row.updated_by] : undefined,
    }),
    [],
  );

  useEffect(() => {
    const db = supabase();
    let cancelled = false;
    let channel: ReturnType<typeof db.channel> | null = null;

    (async () => {
      try {
        const id = await drawingId(name, fileKey);
        const [people, rows] = await Promise.all([
          db.from("profiles").select("id, full_name"),
          db.from("core_entries").select("*").eq("drawing_id", id),
        ]);
        if (people.error) throw people.error;
        if (rows.error) throw rows.error;
        if (cancelled) return;
        idRef.current = id;
        setDrawingId(id);
        names.current = Object.fromEntries(people.data.map((p) => [p.id, p.full_name ?? "—"]));
        setEntries(() => Object.fromEntries((rows.data as Row[]).map((r) => [r.building_id, toEntry(r)])));
        setState("live");

        channel = db
          .channel(`cores-${id}`)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "core_entries", filter: `drawing_id=eq.${id}` },
            (payload) => {
              const row = payload.new as Row;
              if (!row?.building_id || pending.current[row.building_id]) return; // our own unsaved typing wins
              setEntries((prev) => ({ ...prev, [row.building_id]: toEntry(row) }));
            },
          )
          .subscribe();
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
          setState("error");
        }
      }
    })();

    return () => {
      cancelled = true;
      if (channel) db.removeChannel(channel);
    };
  }, [name, fileKey, toEntry, setEntries]);

  const save = useCallback(async (rmsid: string) => {
    const job = pending.current[rmsid];
    const id = idRef.current;
    if (!job || !id) return;
    setState("saving");
    const current = entriesRef.current[rmsid];
    const { error: err } = await supabase()
      .from("core_entries")
      .upsert({
        drawing_id: id,
        building_id: rmsid,
        opened: current?.opened ?? false,
        status: current?.status ?? "not_started",
        cores: current?.cores ?? null,
        actual_floors: current?.floors ?? null,
        issues: current?.issues ?? [],
        note: current?.note ?? "",
      });
    delete pending.current[rmsid];
    if (err) {
      setError(err.message);
      setState("error");
    } else if (!Object.keys(pending.current).length) {
      setState("live");
    }
  }, []);

  const update = useCallback(
    (rmsid: string, patch: Patch) => {
      setEntries((prev) => {
        const next = { ...(prev[rmsid] ?? EMPTY), ...patch, updated: new Date().toISOString() };
        next.opened = isOpened(next.status);
        next.doneAt = next.opened ? (next.doneAt ?? new Date().toISOString()) : null;
        if (next.status === "not_started") next.cores = null;
        if (next.status === "no_cores") next.cores = 0;
        if (next.status !== "blocked") next.issues = [];
        return { ...prev, [rmsid]: next };
      });
      const job = pending.current[rmsid];
      if (job) clearTimeout(job.timer);
      pending.current[rmsid] = { patch, timer: setTimeout(() => void save(rmsid), SAVE_DELAY) };
    },
    [save, setEntries],
  );

  return { entries, update, state, error, drawingId: drawingIdState };
}
