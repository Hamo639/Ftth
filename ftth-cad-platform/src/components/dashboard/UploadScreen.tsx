import { AlertCircle, ArrowLeft, Loader2, Waypoints } from "lucide-react";
import UploadDropzone from "@/components/UploadDropzone";

interface UploadScreenProps {
  file: File | null;
  onFileChange: (file: File | null) => void;
  onAnalyze: () => void;
  loading: boolean;
  loadingText?: string;
  error: string | null;
  onBack?: () => void;
}

const STEPS = [
  ["1", "Upload", "Drop the project DXF drawing."],
  ["2", "Analyze", "Every box, building and X-Box area is read from the drawing."],
  ["3", "Work", "Find buildings on the map, walk to them, record cores, download sheets."],
];

export default function UploadScreen({
  file,
  onFileChange,
  onAnalyze,
  loading,
  loadingText,
  error,
  onBack,
}: UploadScreenProps) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-50 text-slate-900">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.5]"
        style={{
          backgroundImage: "radial-gradient(circle at 1px 1px, var(--color-slate-300) 1px, transparent 0)",
          backgroundSize: "28px 28px",
          maskImage: "radial-gradient(ellipse at top, black 30%, transparent 75%)",
        }}
      />

      {onBack && (
        <button
          type="button"
          onClick={onBack}
          disabled={loading}
          className="absolute left-6 top-6 z-10 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-white hover:text-slate-900 disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4" /> All drawings
        </button>
      )}
      <main className="relative mx-auto max-w-2xl px-6 pb-24 pt-20 text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 shadow-sm">
          <Waypoints className="h-3.5 w-3.5 text-blue-600" /> DQODN · FTTH
        </span>
        <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          From drawing to <span className="text-blue-600">field work</span>
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-slate-500">
          Upload a design drawing once. It is saved for the whole team with its colour map, building details,
          walking directions and field-ready sheets.
        </p>

        <UploadDropzone file={file} onFileChange={onFileChange} disabled={loading} />

        {file && (
          <button
            type="button"
            onClick={onAnalyze}
            disabled={loading}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 font-medium text-white shadow-lg shadow-blue-600/25 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {loading ? (loadingText ?? "Analyzing… large drawings take up to a minute") : "Analyze and save"}
          </button>
        )}

        {error && (
          <p className="mt-4 flex items-center justify-center gap-2 text-sm text-red-600">
            <AlertCircle className="h-4 w-4" />
            {error}
          </p>
        )}

        <ol className="mt-16 grid gap-3 text-left sm:grid-cols-3">
          {STEPS.map(([n, title, text]) => (
            <li key={n} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-600">
                {n}
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-900">{title}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">{text}</p>
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
