"use client";

import ThemeToggle from "@/components/theme/ThemeToggle";
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Boxes,
  Building2,
  ChevronRight,
  FileText,
  Loader2,
  LogOut,
  Network,
  Plus,
  RefreshCw,
  Search,
  Waypoints,
} from "lucide-react";
import { listDrawings, type SavedDrawing } from "@/lib/drawings";

interface DrawingsScreenProps {
  userEmail: string;
  onOpen: (d: SavedDrawing) => void;
  onUpload: () => void;
  onSignOut: () => void;
  opening: string | null; // id of the drawing being opened
  error: string | null;
}

function when(iso: string): string {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days === 0) return `Today, ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString();
}

function size(bytes: number | null): string {
  if (!bytes) return "";
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function Chip({ icon: Icon, value, label }: { icon: typeof Boxes; value?: number; label: string }) {
  if (value === undefined) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">
      <Icon className="h-3.5 w-3.5 text-slate-400" />
      <span className="font-semibold tabular-nums text-slate-800">{value.toLocaleString()}</span> {label}
    </span>
  );
}

export default function DrawingsScreen({ userEmail, onOpen, onUpload, onSignOut, opening, error }: DrawingsScreenProps) {
  const [drawings, setDrawings] = useState<SavedDrawing[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listDrawings()
      .then((rows) => !cancelled && setDrawings(rows))
      .catch((e) => !cancelled && setLoadError(e?.message ?? String(e)));
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (drawings ?? []).filter((d) => !q || d.name.toLowerCase().includes(q) || d.uploadedBy.toLowerCase().includes(q));
  }, [drawings, query]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-6 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 shadow-md shadow-blue-600/25">
            <Waypoints className="h-5 w-5 text-white" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-bold leading-tight">FTTH CAD</p>
            <p className="text-xs text-slate-500">Field Intelligence</p>
          </div>
          <span className="hidden text-sm text-slate-500 sm:block">{userEmail}</span>
          <ThemeToggle />
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Drawings</h1>
            <p className="mt-1 text-sm text-slate-500">
              Every drawing uploaded by the team. Open one to see its map, cores and sheets.
            </p>
          </div>
          <button
            type="button"
            onClick={onUpload}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Upload drawing
          </button>
        </div>

        {(error || loadError) && (
          <p className="mt-6 flex items-center gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error ?? loadError}
          </p>
        )}

        <div className="mt-6 flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search drawings"
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm shadow-sm focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setDrawings(null);
              setLoadError(null);
              setReload((n) => n + 1);
            }}
            title="Refresh"
            className="rounded-lg border border-slate-300 bg-white p-2.5 text-slate-500 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03]">
          {drawings === null && !loadError && (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading drawings…
            </div>
          )}
          {drawings !== null && drawings.length === 0 && (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-50">
                <FileText className="h-5 w-5 text-blue-600" />
              </div>
              <p className="mt-4 font-semibold">No drawings yet</p>
              <p className="mt-1 text-sm text-slate-500">Upload the first DXF and it will stay here for the whole team.</p>
            </div>
          )}
          {drawings !== null && drawings.length > 0 && shown.length === 0 && (
            <p className="px-6 py-10 text-center text-sm text-slate-500">No drawing matches “{query}”.</p>
          )}
          <ul className="divide-y divide-slate-100">
            {shown.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  disabled={opening !== null}
                  onClick={() => onOpen(d)}
                  className="group flex w-full items-center gap-4 px-5 py-4 text-left transition hover:bg-slate-50 disabled:opacity-60"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
                    {opening === d.id ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileText className="h-5 w-5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-900">{d.name}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {when(d.createdAt)}
                      {d.uploadedBy && ` · by ${d.uploadedBy}`}
                      {d.sizeBytes ? ` · ${size(d.sizeBytes)}` : ""}
                    </span>
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      <Chip icon={Network} value={d.stats?.xboxes} label="X-Boxes" />
                      <Chip icon={Building2} value={d.stats?.buildings} label="buildings" />
                      <Chip icon={Boxes} value={d.stats?.boxes} label="FATs" />
                    </span>
                  </span>
                  <span className="hidden text-sm font-medium text-blue-600 opacity-0 transition group-hover:opacity-100 sm:block">
                    {opening === d.id ? "Opening…" : "Open"}
                  </span>
                  <ChevronRight className="h-5 w-5 text-slate-300 transition group-hover:text-blue-600" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
