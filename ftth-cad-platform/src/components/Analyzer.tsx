"use client";

import { useState } from "react";
import { AlertCircle, FileSpreadsheet, Loader2 } from "lucide-react";
import UploadDropzone from "@/components/UploadDropzone";
import ReportSummary from "@/components/ReportSummary";
import NetworkExplorer from "@/components/NetworkExplorer";
import { analyzeDxf, exportExcel, type Report } from "@/lib/api";

type Status = "idle" | "loading" | "done" | "error";

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function Analyzer() {
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  function handleFileChange(next: File | null) {
    setFile(next);
    setReport(null);
    setError(null);
    setExportError(null);
    setStatus("idle");
  }

  async function handleAnalyze() {
    if (!file) return;
    setStatus("loading");
    setError(null);
    try {
      setReport(await analyzeDxf(file));
      setStatus("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unexpected error");
      setStatus("error");
    }
  }

  async function handleExport() {
    if (!file) return;
    setExporting(true);
    setExportError(null);
    try {
      const { blob, filename } = await exportExcel(file);
      saveBlob(blob, filename);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Unexpected error");
    } finally {
      setExporting(false);
    }
  }

  const isLoading = status === "loading";

  return (
    <div>
      <UploadDropzone file={file} onFileChange={handleFileChange} disabled={isLoading || exporting} />

      {file && status !== "done" && (
        <button
          type="button"
          onClick={handleAnalyze}
          disabled={isLoading}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-6 py-3 font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Analyzing…
            </>
          ) : (
            "Analyze drawing"
          )}
        </button>
      )}

      {status === "error" && error && (
        <p className="mt-4 flex items-center justify-center gap-2 text-sm text-red-400">
          <AlertCircle className="h-4 w-4" />
          {error}
        </p>
      )}

      {status === "done" && report && (
        <>
          <div className="mt-6 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-5 py-2.5 text-sm font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-4 w-4" />
              )}
              {exporting ? "Building workbook…" : "Download Excel (field sheets)"}
            </button>
            {exportError && (
              <p className="flex items-center gap-2 text-sm text-red-400">
                <AlertCircle className="h-4 w-4" />
                {exportError}
              </p>
            )}
          </div>
          <ReportSummary report={report} />
          <NetworkExplorer report={report} />
        </>
      )}
    </div>
  );
}
