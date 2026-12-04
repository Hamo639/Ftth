import { useCallback, useEffect, useMemo, useState } from "react";
import type { Report } from "./api";
import { supabase } from "./supabase";

/** A reading of 5 or more on the meter passes. */
export const PASS_MIN = 5;
export const FIBERS = 24; // 16 in use (2 per hub, 8 hubs) + 8 spare
export const USED_FIBERS = 16;

/**
 * Which hub and links a fiber of the X-Box feeds.
 * Port p feeds hubs 2p-1 and 2p; each hub takes 2 fibers: the first for links 1–2, the second for 3–4.
 * Fibers 17–24 are spare.
 */
export function fiberPlan(fiber: number): { spare: boolean; port: number; hub: number; links: string } {
  if (fiber > USED_FIBERS) return { spare: true, port: 0, hub: 0, links: "" };
  const hub = Math.ceil(fiber / 2);
  return { spare: false, port: Math.ceil(hub / 2), hub, links: fiber % 2 === 1 ? "L1–L2" : "L3–L4" };
}

/** "٥٫٢" / "5,2" / " 5.2 " -> 5.2; empty -> null; anything else -> NaN */
export function parsePower(text: string): number | null {
  const t = text
    .trim()
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[٫,]/g, ".");
  if (!t) return null;
  return /^[-+]?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

export const passes = (power: number) => power >= PASS_MIN;

export interface XBoxPlan {
  xbox: string;
  hubs: number[]; // hub numbers drawn for this X-Box
  required: number[]; // fibers that feed a drawn hub
}

/** X-Boxes of the drawing with the hubs drawn under each. */
export function xboxPlans(report: Report): XBoxPlan[] {
  const hubs = new Map<string, Set<number>>();
  for (const d of report.map.devices) {
    if (d.block === "X_BOX_8P" && /^X\d+$/i.test(d.name) && !hubs.has(d.name)) hubs.set(d.name, new Set());
  }
  for (const d of report.map.devices) {
    const m = /^H(\d+)$/i.exec(d.name);
    if (d.block === "HUB_BOX_4P" && m && d.xbox) {
      if (!hubs.has(d.xbox)) hubs.set(d.xbox, new Set());
      hubs.get(d.xbox)!.add(Number(m[1]));
    }
  }
  return [...hubs.entries()]
    .map(([xbox, set]) => {
      const list = [...set].sort((a, b) => a - b);
      const required = list.filter((h) => h <= 8).flatMap((h) => [2 * h - 1, 2 * h]);
      return { xbox, hubs: list, required };
    })
    .sort((a, b) => Number(a.xbox.slice(1)) - Number(b.xbox.slice(1)));
}

export interface Reading {
  power: number | null;
  note: string;
  updatedAt: string;
  updatedBy: string;
}

interface Row {
  xbox: string;
  fiber: number;
  power: number | string | null;
  note: string | null;
  updated_at: string;
  updated_by: string | null;
}

const keyOf = (xbox: string, fiber: number) => `${xbox}#${fiber}`;

export type XBoxState = "not_tested" | "partial" | "passed" | "failed";

export function xboxSummary(plan: XBoxPlan, get: (fiber: number) => Reading | undefined) {
  let tested = 0;
  const failed: number[] = [];
  for (let f = 1; f <= FIBERS; f++) {
    const p = get(f)?.power;
    if (p == null) continue;
    if (plan.required.includes(f)) tested++;
    if (!passes(p)) failed.push(f);
  }
  const need = plan.required.length;
  const state: XBoxState = failed.length
    ? "failed"
    : tested === 0
      ? "not_tested"
      : tested >= need
        ? "passed"
        : "partial";
  return { tested, need, failed, state };
}

/** Pretest readings of one drawing, shared by the team and updated live. */
export function usePretest(drawingId: string | null | undefined) {
  const [readings, setReadings] = useState<Record<string, Reading>>({});
  const [error, setError] = useState<string | null>(null);
  const [people, setPeople] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!drawingId) return;
    const db = supabase();
    let cancelled = false;
    let names: Record<string, string> = {};
    const toReading = (r: Row): Reading => ({
      power: r.power == null ? null : Number(r.power),
      note: r.note ?? "",
      updatedAt: r.updated_at,
      updatedBy: (r.updated_by && names[r.updated_by]) || "",
    });
    const channel = db.channel(`pretest-${drawingId}`);

    (async () => {
      const [p, rows] = await Promise.all([
        db.from("profiles").select("id, full_name"),
        db.from("pretest_readings").select("*").eq("drawing_id", drawingId),
      ]);
      if (cancelled) return;
      if (rows.error) {
        setError(rows.error.message);
        return;
      }
      names = Object.fromEntries((p.data ?? []).map((x) => [x.id, x.full_name ?? ""]));
      setPeople(names);
      setReadings(Object.fromEntries((rows.data as Row[]).map((r) => [keyOf(r.xbox, r.fiber), toReading(r)])));
      channel
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "pretest_readings", filter: `drawing_id=eq.${drawingId}` },
          (payload) => {
            if (payload.eventType === "DELETE") {
              const old = payload.old as Partial<Row>;
              if (old.xbox && old.fiber) {
                setReadings((all) => {
                  const next = { ...all };
                  delete next[keyOf(old.xbox!, old.fiber!)];
                  return next;
                });
              }
              return;
            }
            const row = payload.new as Row;
            if (row?.xbox) setReadings((all) => ({ ...all, [keyOf(row.xbox, row.fiber)]: toReading(row) }));
          },
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      void db.removeChannel(channel);
    };
  }, [drawingId]);

  const get = useCallback((xbox: string, fiber: number) => readings[keyOf(xbox, fiber)], [readings]);

  /** Save one reading; null clears it. */
  const save = useCallback(
    async (xbox: string, fiber: number, power: number | null) => {
      if (!drawingId) throw new Error("The drawing is not connected yet");
      const db = supabase();
      const k = keyOf(xbox, fiber);
      if (power == null) {
        const { error: err } = await db
          .from("pretest_readings")
          .delete()
          .match({ drawing_id: drawingId, xbox, fiber });
        if (err) throw err;
        setReadings((all) => {
          const next = { ...all };
          delete next[k];
          return next;
        });
        return;
      }
      const { data, error: err } = await db
        .from("pretest_readings")
        .upsert({ drawing_id: drawingId, xbox, fiber, power }, { onConflict: "drawing_id,xbox,fiber" })
        .select("*")
        .single();
      if (err) throw err;
      const r = data as Row;
      setReadings((all) => ({
        ...all,
        [k]: {
          power: Number(r.power),
          note: r.note ?? "",
          updatedAt: r.updated_at,
          updatedBy: (r.updated_by && people[r.updated_by]) || "",
        },
      }));
    },
    [drawingId, people],
  );

  /** { X34: { "1": 5.6, ... } } for the Excel and the offline copy */
  const byXBox = useCallback(() => {
    const out: Record<string, Record<string, number>> = {};
    for (const [k, r] of Object.entries(readings)) {
      if (r.power == null) continue;
      const [x, f] = k.split("#");
      (out[x] ??= {})[f] = r.power;
    }
    return out;
  }, [readings]);

  const count = useMemo(() => Object.keys(readings).length, [readings]);
  return { readings, get, save, byXBox, error, count, ready: Boolean(drawingId) };
}

export type PretestApi = ReturnType<typeof usePretest>;
