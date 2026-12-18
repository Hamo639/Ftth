import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MapDevice } from "./api";
import { supabase } from "./supabase";

/** Box and cable installation on site, per box ("X34/H2L1B3"). */
export type InstallStatus = "installed" | "problem" | null; // null = not yet

export interface Install {
  status: InstallStatus; // the box
  cableStatus: InstallStatus; // the cable that feeds the box
  cableActual: number | null; // metres actually used; null = as designed
  note: string;
  updatedAt: string;
  updatedBy: string;
}

export type InstallPatch = Partial<Pick<Install, "status" | "cableStatus" | "cableActual" | "note">>;

export const INSTALL = {
  none: { ar: "لسه", color: "#94a3b8" },
  installed: { ar: "اتركب", color: "#16a34a" },
  problem: { ar: "مشكلة", color: "#dc2626" },
} as const;

export const installKey = (d: Pick<MapDevice, "xbox" | "name">) => `${d.xbox}/${d.name}`;

/** Boxes the team installs: FATs, closures and hubs (the X-Box cabinet is not tracked here). */
export const isInstallable = (d: MapDevice) => d.block !== "X_BOX_8P";

export const designLength = (d: MapDevice): number | null => {
  const n = Number.parseFloat(d.cable_length);
  return Number.isFinite(n) ? n : null;
};

/** Colour of a box on the map: green when box and cable are in, red on a problem, amber when half done. */
export function installColor(i: Install | undefined): string | null {
  if (!i) return null;
  if (i.status === "problem" || i.cableStatus === "problem") return INSTALL.problem.color;
  if (i.status === "installed" && i.cableStatus === "installed") return INSTALL.installed.color;
  if (i.status === "installed" || i.cableStatus === "installed") return "#f59e0b";
  return null;
}

interface Row {
  box_key: string;
  status: InstallStatus;
  cable_status: InstallStatus;
  cable_actual: number | string | null;
  note: string | null;
  updated_at: string;
  updated_by: string | null;
}

const EMPTY: Install = { status: null, cableStatus: null, cableActual: null, note: "", updatedAt: "", updatedBy: "" };

/** Installation records of one drawing, shared by the team and updated live. */
export function useInstalls(drawingId: string | null | undefined) {
  const [installs, setInstalls] = useState<Record<string, Install>>({});
  const [error, setError] = useState<string | null>(null);
  const names = useRef<Record<string, string>>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pending = useRef<Record<string, Install>>({});

  const toInstall = useCallback(
    (r: Row): Install => ({
      status: r.status,
      cableStatus: r.cable_status,
      cableActual: r.cable_actual == null ? null : Number(r.cable_actual),
      note: r.note ?? "",
      updatedAt: r.updated_at,
      updatedBy: (r.updated_by && names.current[r.updated_by]) || "",
    }),
    [],
  );

  useEffect(() => {
    if (!drawingId) return;
    const db = supabase();
    let cancelled = false;
    const channel = db.channel(`installs-${drawingId}`);
    (async () => {
      const [p, rows] = await Promise.all([
        db.from("profiles").select("id, full_name"),
        db.from("box_installs").select("*").eq("drawing_id", drawingId),
      ]);
      if (cancelled) return;
      if (rows.error) {
        setError(rows.error.message);
        return;
      }
      names.current = Object.fromEntries((p.data ?? []).map((x) => [x.id, x.full_name ?? ""]));
      setInstalls(Object.fromEntries((rows.data as Row[]).map((r) => [r.box_key, toInstall(r)])));
      channel
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "box_installs", filter: `drawing_id=eq.${drawingId}` },
          (payload) => {
            if (payload.eventType === "DELETE") {
              const key = (payload.old as Partial<Row>).box_key;
              if (key)
                setInstalls((all) => {
                  const next = { ...all };
                  delete next[key];
                  return next;
                });
              return;
            }
            const row = payload.new as Row;
            if (row?.box_key && !pending.current[row.box_key]) {
              setInstalls((all) => ({ ...all, [row.box_key]: toInstall(row) }));
            }
          },
        )
        .subscribe();
    })();
    return () => {
      cancelled = true;
      void db.removeChannel(channel);
    };
  }, [drawingId, toInstall]);

  /** Change a box: shown at once, saved half a second later (several taps become one save). */
  const update = useCallback(
    (key: string, patch: InstallPatch) => {
      setInstalls((all) => {
        const next = { ...(all[key] ?? EMPTY), ...patch, updatedAt: new Date().toISOString() };
        pending.current[key] = next;
        return { ...all, [key]: next };
      });
      if (!drawingId) {
        setError("Not saved: the drawing is not connected to the team database yet");
        return;
      }
      clearTimeout(timers.current[key]);
      timers.current[key] = setTimeout(async () => {
        const i = pending.current[key];
        if (!i) return;
        const { error: err } = await supabase()
          .from("box_installs")
          .upsert(
            {
              drawing_id: drawingId,
              box_key: key,
              status: i.status,
              cable_status: i.cableStatus,
              cable_actual: i.cableActual,
              note: i.note || null,
            },
            { onConflict: "drawing_id,box_key" },
          );
        delete pending.current[key];
        setError(err ? err.message : null);
      }, 500);
    },
    [drawingId],
  );

  const counts = useMemo(() => {
    const v = Object.values(installs);
    const problem = (i: Install) => i.status === "problem" || i.cableStatus === "problem";
    return {
      boxes: v.filter((i) => i.status === "installed").length,
      cables: v.filter((i) => i.cableStatus === "installed").length,
      both: v.filter((i) => i.status === "installed" && i.cableStatus === "installed").length,
      half: v.filter((i) => !problem(i) && (i.status === "installed") !== (i.cableStatus === "installed")).length,
      problems: v.filter(problem).length,
    };
  }, [installs]);

  return { installs, update, error, counts };
}

export type InstallsApi = ReturnType<typeof useInstalls>;
