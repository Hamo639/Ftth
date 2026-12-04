import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

export type PortStatus = "free" | "reserved" | "active" | "faulty";

export const PORT_STATUSES: { id: PortStatus; label: string; ar: string; color: string; soft: string; text: string }[] = [
  { id: "free", label: "Free", ar: "فاضي", color: "#94a3b8", soft: "#f8fafc", text: "#475569" },
  { id: "reserved", label: "Reserved", ar: "محجوز", color: "#f59e0b", soft: "#fef3c7", text: "#92400e" },
  { id: "active", label: "Active", ar: "شغال", color: "#16a34a", soft: "#dcfce7", text: "#166534" },
  { id: "faulty", label: "Faulty", ar: "بايظ", color: "#dc2626", soft: "#fee2e2", text: "#991b1b" },
];
export const PORT_STATUS = Object.fromEntries(PORT_STATUSES.map((s) => [s.id, s])) as Record<
  PortStatus,
  (typeof PORT_STATUSES)[number]
>;

export interface PortEntry {
  boxKey: string;
  port: number;
  status: PortStatus;
  apartment: string;
  customer: string;
  phone: string;
  ontSerial: string;
  note: string;
  updated: string;
  updatedBy: string;
}

export type PortPatch = Partial<Pick<PortEntry, "status" | "apartment" | "customer" | "phone" | "ontSerial" | "note">>;

interface Row {
  box_key: string;
  port: number;
  status: PortStatus;
  apartment: string | null;
  customer: string | null;
  phone: string | null;
  ont_serial: string | null;
  note: string | null;
  updated_at: string;
  updated_by: string | null;
}

export const portId = (boxKey: string, port: number) => `${boxKey}#${port}`;
const SAVE_DELAY = 700;

export function emptyPort(boxKey: string, port: number): PortEntry {
  return { boxKey, port, status: "free", apartment: "", customer: "", phone: "", ontSerial: "", note: "", updated: "", updatedBy: "" };
}

/** Ports of every FAT in one drawing, shared by the team and updated live. */
export function usePorts(drawingId: string | null | undefined) {
  const [ports, setPorts] = useState<Record<string, PortEntry>>({});
  const [error, setError] = useState<string | null>(null);
  const portsRef = useRef<Record<string, PortEntry>>({});
  const names = useRef<Record<string, string>>({});
  const pending = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const put = useCallback((fn: (p: Record<string, PortEntry>) => Record<string, PortEntry>) => {
    portsRef.current = fn(portsRef.current);
    setPorts(portsRef.current);
  }, []);

  const toEntry = useCallback(
    (r: Row): PortEntry => ({
      boxKey: r.box_key,
      port: r.port,
      status: r.status,
      apartment: r.apartment ?? "",
      customer: r.customer ?? "",
      phone: r.phone ?? "",
      ontSerial: r.ont_serial ?? "",
      note: r.note ?? "",
      updated: r.updated_at,
      updatedBy: (r.updated_by && names.current[r.updated_by]) || "",
    }),
    [],
  );

  useEffect(() => {
    if (!drawingId) return;
    const db = supabase();
    let cancelled = false;
    const channel = db.channel(`ports-${drawingId}`);
    (async () => {
      const [people, rows] = await Promise.all([
        db.from("profiles").select("id, full_name"),
        db.from("fat_ports").select("*").eq("drawing_id", drawingId),
      ]);
      if (cancelled) return;
      if (rows.error) {
        setError(rows.error.message);
        return;
      }
      names.current = Object.fromEntries((people.data ?? []).map((p) => [p.id, p.full_name ?? ""]));
      put(() => Object.fromEntries((rows.data as Row[]).map((r) => [portId(r.box_key, r.port), toEntry(r)])));
      channel
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "fat_ports", filter: `drawing_id=eq.${drawingId}` },
          (payload) => {
            const row = payload.new as Row;
            if (!row?.box_key) return;
            const id = portId(row.box_key, row.port);
            if (pending.current[id]) return; // our own unsaved typing wins
            put((p) => ({ ...p, [id]: toEntry(row) }));
          },
        )
        .subscribe();
    })();
    return () => {
      cancelled = true;
      void db.removeChannel(channel);
    };
  }, [drawingId, put, toEntry]);

  const update = useCallback(
    (boxKey: string, port: number, patch: PortPatch) => {
      const id = portId(boxKey, port);
      put((p) => ({ ...p, [id]: { ...(p[id] ?? emptyPort(boxKey, port)), ...patch, updated: new Date().toISOString() } }));
      clearTimeout(pending.current[id]);
      pending.current[id] = setTimeout(async () => {
        const e = portsRef.current[id];
        if (!drawingId || !e) return;
        const { error: err } = await supabase().from("fat_ports").upsert({
          drawing_id: drawingId,
          box_key: boxKey,
          port,
          status: e.status,
          apartment: e.apartment || null,
          customer: e.customer || null,
          phone: e.phone || null,
          ont_serial: e.ontSerial || null,
          note: e.note || null,
        });
        delete pending.current[id];
        setError(err ? err.message : null);
      }, SAVE_DELAY);
    },
    [drawingId, put],
  );

  return { ports, update, error, ready: Boolean(drawingId) };
}

export type PortsApi = ReturnType<typeof usePorts>;

/** Ports of one box, numbered 1..count, filled with what was recorded. */
export function portsOf(api: PortsApi, boxKey: string, count: number): PortEntry[] {
  return Array.from({ length: count }, (_, i) => api.ports[portId(boxKey, i + 1)] ?? emptyPort(boxKey, i + 1));
}
