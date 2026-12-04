"use client";

import { useRef, useState } from "react";
import { FileUp, FileCheck2, X, AlertCircle } from "lucide-react";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface UploadDropzoneProps {
  file: File | null;
  onFileChange: (file: File | null) => void;
  disabled?: boolean;
}

export default function UploadDropzone({
  file,
  onFileChange,
  disabled = false,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  function handleFile(selected: File | undefined) {
    if (!selected) return;

    if (!selected.name.toLowerCase().endsWith(".dxf")) {
      onFileChange(null);
      setError("Only .dxf files are supported.");
      return;
    }

    setError(null);
    onFileChange(selected);
  }

  function clear() {
    setError(null);
    onFileChange(null);
  }

  if (file) {
    return (
      <div className="mt-12 flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-blue-50 ring-1 ring-blue-500/30">
            <FileCheck2 className="h-6 w-6 text-blue-600" />
          </div>
          <div>
            <p className="font-medium text-slate-900">{file.name}</p>
            <p className="text-sm text-slate-500">{formatSize(file.size)}</p>
          </div>
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={clear}
            aria-label="Remove file"
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="mt-12">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFile(e.dataTransfer.files[0]);
        }}
        className={`group cursor-pointer rounded-2xl border border-dashed p-12 shadow-sm transition ${
          isDragging
            ? "border-blue-400 bg-blue-50"
            : "border-slate-300 bg-white hover:border-blue-400 hover:bg-blue-50/30"
        }`}
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 ring-1 ring-blue-500/30 transition group-hover:bg-blue-100">
          <FileUp className="h-6 w-6 text-blue-600" />
        </div>
        <p className="mt-5 text-lg font-semibold text-slate-900">Drag & drop your DXF file here</p>
        <p className="mt-1 text-sm text-slate-500">or click to browse · .dxf files only</p>

        <input
          ref={inputRef}
          type="file"
          accept=".dxf"
          className="hidden"
          onChange={(e) => {
            handleFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>

      {error && (
        <p className="mt-4 flex items-center justify-center gap-2 text-sm text-red-600">
          <AlertCircle className="h-4 w-4" />
          {error}
        </p>
      )}
    </div>
  );
}
