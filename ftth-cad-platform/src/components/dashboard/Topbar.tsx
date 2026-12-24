"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Building2,
  Cable,
  AppWindow,
  Check,
  ChevronDown,
  CloudOff,
  Download,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  LogOut,
  Package,
  Smartphone,
  ClipboardCheck,
} from "lucide-react";
import ThemeToggle from "@/components/theme/ThemeToggle";
import type { ExcelKind, SheetStyle } from "@/lib/api";
import type { ToolTab } from "./SiteTools";
import type { SyncState } from "@/lib/cores";

interface TopbarProps {
  source: string;
  onStartOver: () => void;
  onSignOut: () => void;
  userEmail: string;
  sync: SyncState;
  syncError: string | null;
  onExport: (kind: ExcelKind, xbox: string, style: SheetStyle) => void;
  xboxes: string[];
  onTool: (tab: ToolTab) => void;
  exporting: ExcelKind | null;
  exportError: string | null;
}

const DOWNLOADS: { kind: ExcelKind; label: string; hint: string; icon: typeof FileText; perX?: boolean }[] = [
  { kind: "sheet-combined", label: "Cores & cables", hint: "الكور والبوكسات والكابلات مع بعض", icon: ClipboardCheck, perX: true },
  { kind: "sheet-cores", label: "Cores", hint: "الكور لوحدها: حالة كل عمارة وعدد الكور", icon: Building2, perX: true },
  { kind: "sheet-cables", label: "Boxes & cables", hint: "بوكس بوكس: كابل الرسمة والفعلي", icon: Cable, perX: true },
  { kind: "sheet-materials", label: "Materials", hint: "المطلوب واللي اتركب والناقص", icon: Package, perX: true },
  { kind: "offline", label: "Offline copy (HTML)", hint: "One file for the phone, works with no internet", icon: Smartphone },
  { kind: "dxf", label: "Simple drawing (DXF)", hint: "Coloured X-Box areas + building ids", icon: Layers },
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
  xboxes,
  onTool,
  exporting,
  exportError,
}: TopbarProps) {
  const [menu, setMenu] = useState<"download" | "user" | null>(null);
  const [dx, setDx] = useState(""); // X-Box for the per-X downloads ("" = all)
  const [style, setStyle] = useState<SheetStyle>("simple");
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
            <label className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 pb-2.5 pt-1.5 text-xs font-medium text-slate-500">
              X-Box
              <select
                value={dx}
                onChange={(e) => setDx(e.target.value)}
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm font-semibold text-slate-800"
              >
                <option value="">All X (sheet per X)</option>
                {xboxes.map((x) => (
                  <option key={x} value={x}>
                    {x} only
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-xs font-medium text-slate-500">
              Sheet
              <div className="flex rounded-lg bg-slate-100 p-0.5">
                {(
                  [
                    ["simple", "Simple"],
                    ["detailed", "Detailed"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setStyle(id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      style === id ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {DOWNLOADS.map(({ kind, label, hint, icon: Icon, perX }) => (
              <button
                key={kind}
                type="button"
                disabled={exporting !== null}
                onClick={() => {
                  close();
                  onExport(kind, perX ? dx : "", style);
                }}
                className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-slate-50 disabled:opacity-50"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  {exporting === kind ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
                </span>
                <span>
                  <span className="block text-sm font-medium text-slate-900">
                    {label}
                    {perX && (
                      <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700">
                        {dx || "all X"} · {style === "simple" ? "simple" : "detailed"}
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-slate-500" dir="auto">{hint}</span>
                </span>
              </button>
            ))}
            <div className="mt-1 grid grid-cols-3 gap-1 border-t border-slate-100 px-1 pt-2" dir="rtl">
              {(
                [
                  ["compare", "🆕 نسخة جديدة من الرسمة"],
                  ["statement", "🧾 المستخلص"],
                  ["weekly", "📈 التقرير الأسبوعي"],
                ] as const
              ).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    close();
                    onTool(t);
                  }}
                  className="rounded-lg px-2.5 py-2 text-right text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {label}
                </button>
              ))}
            </div>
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
