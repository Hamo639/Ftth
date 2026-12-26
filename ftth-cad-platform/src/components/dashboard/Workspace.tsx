"use client";

import { useState } from "react";
import NetworkExplorer from "@/components/NetworkExplorer";
import { type ExcelKind, exportExcel, type Report, type SheetStyle } from "@/lib/api";
import { useCores } from "@/lib/cores";
import { supabase } from "@/lib/supabase";
import CoresView from "./CoresView";
import OverviewView from "./OverviewView";
import { useFaults } from "@/lib/faults";
import { usePretest } from "@/lib/pretest";
import { useInstalls } from "@/lib/installs";
import PretestView from "./PretestView";
import InstallView from "./InstallView";
import FieldImport from "./FieldImport";
import SiteTools, { type ToolTab } from "./SiteTools";
import DailyReport from "./DailyReport";
import FaultsView from "./FaultsView";
import MaterialsView from "./MaterialsView";
import Sidebar, { BottomNav, type View } from "./Sidebar";
import Topbar from "./Topbar";

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

interface WorkspaceProps {
  getFile: () => Promise<File>; // the DXF, downloaded only when an export needs it
  fileKey: string;
  report: Report;
  userEmail: string;
  notice?: string | null;
  onStartOver: () => void;
}

/** Everything after a drawing is analysed. Remounted per drawing, so the cores store loads its own data. */
export default function Workspace({ getFile, fileKey, report, userEmail, notice, onStartOver }: WorkspaceProps) {
  const cores = useCores(report.source, fileKey);
  const faults = useFaults(cores.drawingId);
  const pretest = usePretest(cores.drawingId);
  const installs = useInstalls(cores.drawingId);
  const [installX, setInstallX] = useState<string | null>(null);
  const [view, setView] = useState<View>("overview");
  const [mapX, setMapX] = useState<string | null>(null);
  const [focusHandle, setFocusHandle] = useState<string | null>(null);
  const [exporting, setExporting] = useState<ExcelKind | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [tool, setTool] = useState<ToolTab | null>(null);

  async function download(kind: ExcelKind, xbox = "", style: SheetStyle = "simple") {
    setExporting(kind);
    setExportError(null);
    try {
      const { blob, filename } = await exportExcel(await getFile(), cores.entries, kind, pretest.byXBox(), installs.installs, xbox, style, cores.drawingId ?? null);
      saveBlob(blob, filename);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Unexpected error");
    } finally {
      setExporting(null);
    }
  }

  function openMap(options: { x?: string | null; handle?: string | null }) {
    setMapX(options.x ?? null);
    setFocusHandle(options.handle ?? null);
    setView("map");
  }

  const opened = Object.values(cores.entries).filter((e) => e.opened).length;
  const xboxes = [...new Set(report.map.devices.map((d) => d.xbox).filter((v) => /^X\d+$/.test(v)))].sort(
    (a, b) => Number(a.slice(1)) - Number(b.slice(1)),
  );

  return (
    <div className="flex h-dvh bg-slate-50 text-slate-900">
      <Sidebar
        view={view}
        onChange={setView}
        openedCount={opened}
        buildingCount={report.summary.buildings}
        faults={faults.open.length}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          source={report.source}
          onStartOver={onStartOver}
          onSignOut={() => void supabase().auth.signOut()}
          userEmail={userEmail}
          sync={cores.state}
          syncError={cores.error}
          onExport={(kind, xbox, style) => void download(kind, xbox, style)}
          xboxes={xboxes}
          onTool={setTool}
          exporting={exporting}
          exportError={exportError}
        />
        {exportError && (
          <p className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700 sm:hidden">{exportError}</p>
        )}
        {notice && (
          <p className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-sm text-amber-800">{notice}</p>
        )}
        <main className="flex-1 overflow-y-auto p-3 pb-24 sm:p-6 md:pb-6">
          {view === "overview" && (
            <OverviewView
              report={report}
              cores={cores.entries}
              installs={installs.installs}
              faults={faults.open}
              onOpenMap={(x) => openMap({ x })}
              onOpenItem={(x, handle) => openMap({ x, handle })}
              onOpenInstall={(x) => {
                setInstallX(x);
                setView("install");
              }}
            />
          )}
          {view === "map" && (
            <NetworkExplorer
              key={`${mapX ?? "all"}-${focusHandle ?? "none"}`}
              report={report}
              initialX={mapX}
              focusHandle={focusHandle}
              cores={cores}
              faults={faults}
              installs={installs}
            />
          )}
          {view === "cores" && (
            <CoresView report={report} cores={cores} onShowOnMap={(handle) => openMap({ handle })} />
          )}
          {view === "install" && (
            <InstallView
              key={installX ?? "first"}
              initialX={installX}
              report={report}
              installs={installs}
              onShowOnMap={(handle) => openMap({ handle })}
              onReport={(xbox, style) => void download("sheet-cables", xbox, style)}
              reportBusy={exporting === "sheet-cables"}
              onImport={() => setImporting(true)}
            />
          )}
          {view === "pretest" && (
            <PretestView
              report={report}
              pretest={pretest}
              onDownload={() => void download("pretest")}
              downloading={exporting === "pretest"}
            />
          )}
          {view === "faults" && (
            <FaultsView report={report} faults={faults} onShowOnMap={(handle) => openMap({ handle })} />
          )}
          {view === "materials" && (
            <MaterialsView
              report={report}
              onDownload={(xbox, style) => void download("sheet-materials", xbox, style)}
              downloading={exporting === "sheet-materials"}
            />
          )}
          {view === "report" && (
            <DailyReport report={report} entries={cores.entries} faults={faults.faults} installs={installs.installs} />
          )}
        </main>
        <BottomNav view={view} onChange={setView} faults={faults.open.length} />
      </div>
      {tool && (
        <SiteTools
          tab={tool}
          report={report}
          drawingId={cores.drawingId}
          cores={cores.entries}
          installs={installs.installs}
          pretest={pretest.byXBox()}
          getFile={getFile}
          onClose={() => setTool(null)}
        />
      )}
      {importing && (
        <FieldImport
          report={report}
          drawingId={cores.drawingId}
          cores={cores.entries}
          installs={installs.installs}
          readings={pretest.readings}
          onClose={() => setImporting(false)}
        />
      )}
    </div>
  );
}
