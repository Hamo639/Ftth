"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AppWindow,
  HardHat,
  Check,
  ChevronDown,
  ClipboardList,
  CloudOff,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  LogOut,
  Package,
  Smartphone,
  Gauge,
  ClipboardCheck,
} from "lucide-react";
import ThemeToggle from "@/components/theme/ThemeToggle";
import type { ExcelKind } from "@/lib/api";
import type { SyncState } from "@/lib/cores";

interface TopbarProps {
  source: string;
  onStartOver: () => void;
  onSignOut: () => void;
  userEmail: string;
  sync: SyncState;
  syncError: string | null;
  onExport: (kind: ExcelKind) => void;
  exporting: ExcelKind | null;
  exportError: string | null;
}

const DOWNLOADS: { kind: ExcelKind; label: string; hint: string; icon: typeof FileText }[] = [
  { kind: "cores", label: "Cores Excel", hint: "Summary + one sheet per X-Box", icon: ClipboardList },
  { kind: "field", label: "Field Excel", hint: "Every box, building and floor", icon: FileSpreadsheet },
  { kind: "dxf", label: "Simple drawing (DXF)", hint: "Coloured X-Box areas + building ids", icon: Layers },
  { kind: "bom", label: "Materials (BOM)", hint: "Boxes by type + cable metres per X-Box", icon: Package },
  { kind: "progress", label: "Site progress", hint: "Cores + every box & cable installed, per X-Box and building", icon: ClipboardCheck },
  { kind: "tracker", label: "Materials tracker", hint: "Per X-Box: required vs installed, % done, missing", icon: ClipboardCheck },
  { kind: "contractor", label: "Contractor sheet (all X)", hint: "Cores, cables actual vs drawing, problems · one X: Installation page", icon: HardHat },
  { kind: "pretest", label: "Pretest Excel", hint: "Every X-Box fiber: hub, links, reading, pass / fail", icon: Gauge },
  { kind: "offline", label: "Offline copy (HTML)", hint: "One file for the phone, works with no internet", icon: Smartphone },
];

function SyncPill({ sync, error }: { sync: SyncState; error: string | null }) {
  if (sync === "error") {
    return (
      <span
        title={error ?? undefined}
        className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 ring-1 ring-red-200"
      >
        <CloudOff className="h-3.5 w-3.5" />
        Not saved
      </span>
    );
  }
  const live = sync === "live";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
      {live ? (
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
        </span>
      ) : (
        <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
      )}
      {live ? "Live · saved" : sync === "saving" ? "Saving…" : "Connecting…"}
    </span>
  );
}

function useOutsideClose(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

export default function Topbar({
  source,
  onStartOver,
  onSignOut,
  userEmail,
  sync,
  syncError,
  onExport,
  exporting,
  exportError,
}: TopbarProps) {
  const [menu, setMenu] = useState<"download" | "user" | null>(null);
  const close = () => setMenu(null);
  const downloadRef = useOutsideClose(menu === "download", close);
  const userRef = useOutsideClose(menu === "user", close);
  const initial = (userEmail[0] ?? "?").toUpperCase();

  return (
    <header className="flex items-center gap-2 border-b border-slate-200 bg-white/80 px-3 py-2.5 backdrop-blur sm:gap-3 sm:px-6 sm:py-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 sm:flex">
          <FileText className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0">
          <p className="hidden text-[11px] font-medium uppercase tracking-wider text-slate-400 sm:block">Drawing</p>
          <p className="truncate text-sm font-semibold text-slate-900" title={source}>
            {source}
          </p>
        </div>
        <span className="hidden sm:inline-flex">
          <SyncPill sync={sync} error={syncError} />
        </span>
        <span
          className={`h-2.5 w-2.5 shrink-0 rounded-full sm:hidden ${
            sync === "error" ? "bg-red-500" : sync === "live" ? "bg-emerald-500" : "bg-slate-300"
          }`}
          title={sync}
        />
      </div>

      {exportError && (
        <p className="hidden items-center gap-1 text-xs text-red-600 sm:flex">
          <AlertCircle className="h-4 w-4" />
          {exportError}
        </p>
      )}

      <button
        type="button"
        onClick={onStartOver}
        title="All drawings"
        className="inline-flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:px-3"
      >
        <FolderOpen className="h-4 w-4" />
        <span className="hidden sm:inline">All drawings</span>
      </button>

      <ThemeToggle />

      <div ref={downloadRef} className="relative">
        <button
          type="button"
          onClick={() => setMenu(menu === "download" ? null : "download")}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-2.5 py-2 text-sm font-medium text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-700 sm:px-3.5"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          <span className="hidden sm:inline">{exporting ? "Preparing…" : "Download"}</span>
          <ChevronDown className="hidden h-4 w-4 opacity-70 sm:block" />
        </button>
        {menu === "download" && (
          <div className="absolute right-0 z-30 mt-2 w-[min(18rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10">
            {DOWNLOADS.map(({ kind, label, hint, icon: Icon }) => (
              <button
                key={kind}
                type="button"
                disabled={exporting !== null}
                onClick={() => {
                  close();
                  onExport(kind);
                }}
                className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-slate-50 disabled:opacity-50"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  {exporting === kind ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
                </span>
                <span>
                  <span className="block text-sm font-medium text-slate-900">{label}</span>
                  <span className="block text-xs text-slate-500">{hint}</span>
                </span>
              </button>
            ))}
            <a
              href="/field/index.html"
              target="_blank"
              rel="noopener"
              onClick={close}
              className="mt-1 flex w-full items-start gap-3 rounded-lg border-t border-slate-100 px-3 py-2.5 pt-3 text-left transition hover:bg-slate-50"
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <AppWindow className="h-4 w-4" />
              </span>
              <span>
                <span className="block text-sm font-medium text-slate-900">Field app (install on phone)</span>
                <span className="block text-xs text-slate-500">Open this link in Chrome on the phone, install it, then open the offline copy in it</span>
              </span>
            </a>
          </div>
        )}
      </div>

      <div ref={userRef} className="relative">
        <button
          type="button"
          onClick={() => setMenu(menu === "user" ? null : "user")}
          title={userEmail}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-linear-to-br from-slate-700 to-slate-900 text-sm font-semibold text-white ring-2 dark:text-slate-950 ring-white transition hover:opacity-90"
        >
          {initial}
        </button>
        {menu === "user" && (
          <div className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10">
            <div className="flex items-center gap-2 px-3 py-2.5">
              <Check className="h-4 w-4 text-emerald-600" />
              <span className="truncate text-sm text-slate-700">{userEmail}</span>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 transition hover:bg-red-50"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
