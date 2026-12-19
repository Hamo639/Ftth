"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, FileUp, Loader2, TriangleAlert, Upload, X } from "lucide-react";
import { type FieldExcel, readFieldExcel, type Report } from "@/lib/api";
import type { CoreEntry } from "@/lib/cores";
import { applyImport, type ImportPlan, planImport } from "@/lib/fieldImport";
import { type Install, installKey } from "@/lib/installs";
import type { Reading } from "@/lib/pretest";

interface FieldImportProps {
  report: Report;
  drawingId: string | null | undefined;
  cores: Record<string, CoreEntry>;
  installs: Record<string, Install>;
  readings: Record<string, Reading>;
  onClose: () => void;
}

const base = (name: string) => name.replace(/\.dxf$/i, "").trim().toLowerCase();

/** Upload the Excel exported from the phone and move what was recorded on site into the website. */
export default function FieldImport({ report, drawingId, cores, installs, readings, onClose }: FieldImportProps) {
  const [busy, setBusy] = useState<"read" | "apply" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<FieldExcel | null>(null);
  const [fileName, setFileName] = useState("");
  const [done, setDone] = useState<ImportPlan | null>(null);

  const known = useMemo(
    () => ({
      buildings: new Set(report.map.buildings.map((b) => b.rmsid)),
      boxes: new Set(report.map.devices.map(installKey)),
    }),
    [report.map],
  );
  const plan = useMemo(
    () => (data && drawingId ? planImport(drawingId, data, cores, installs, readings, known) : null),
    [data, drawingId, cores, installs, readings, known],
  );
  const otherDrawing = data && data.title && base(data.title) !== base(report.source);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setDone(null);
    setData(null);
    setFileName(file.name);
    setBusy("read");
    try {
      setData(await readFieldExcel(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function apply() {
    if (!plan) return;
    setBusy("apply");
    setError(null);
    try {
      await applyImport(plan);
      setDone(plan);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const changes = plan ? plan.cores.length + plan.installs.length + plan.pretest.length : 0;
  const boxes = plan?.installs.filter((r) => r.status).length ?? 0;
  const cables = plan?.installs.filter((r) => r.cable_status).length ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        dir="rtl"
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <FileUp className="h-5 w-5 text-blue-600" /> رفع Excel الموبايل
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              الملف اللي طلّعته من النسخة الأوفلاين أو تطبيق FTTH Field (من صفحة الملخص). بينقل الكور والبوكسات
              والكابلات والطول الفعلي وقراءات الـ Pretest.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {!drawingId && (
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            الرسمة لسه مش متوصلة بقاعدة البيانات، استنى ثواني وجرب تاني.
          </p>
        )}

        <label className="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-6 text-center hover:border-blue-400 hover:bg-blue-50/40">
          {busy === "read" ? <Loader2 className="h-6 w-6 animate-spin text-blue-600" /> : <Upload className="h-6 w-6 text-blue-600" />}
          <span className="text-sm font-semibold">{fileName || "اختار ملف الـ Excel"}</span>
          <span className="text-xs text-slate-500">xlsx · من الموبايل</span>
          <input type="file" accept=".xlsx" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
        </label>

        {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {data && plan && !done && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">الرسمة</span>
                <span className="font-semibold" dir="ltr">{data.title || "—"}</span>
              </div>
              <div className="mt-1 flex justify-between gap-2">
                <span className="text-slate-500">X</span>
                <span className="font-semibold" dir="ltr">{data.xs.join(", ") || "—"}</span>
              </div>
              <div className="mt-1 flex justify-between gap-2">
                <span className="text-slate-500">اتطلّع</span>
                <span dir="ltr">{data.exported ? new Date(data.exported).toLocaleString() : "—"}</span>
              </div>
            </div>

            {otherDrawing && (
              <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                الملف ده من رسمة تانية ({data.title}). هيتنقل بس اللي أرقامه موجودة في الرسمة المفتوحة.
              </p>
            )}

            <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              {[
                ["عماير (كور)", plan.cores.length],
                ["بوكسات", boxes],
                ["كابلات", cables],
                ["Pretest", plan.pretest.length],
              ].map(([label, n]) => (
                <div key={label as string} className="rounded-xl border border-slate-200 px-2 py-3">
                  <div className="text-2xl font-bold text-blue-700">{n}</div>
                  <div className="text-xs text-slate-500">{label}</div>
                </div>
              ))}
            </div>

            <ul className="space-y-1 text-xs leading-5 text-slate-500">
              {plan.same > 0 && <li>• {plan.same} زي ما هي على الموقع (مش هتتغير).</li>}
              {plan.older > 0 && <li>• {plan.older} اتعدّلت على الموقع بعد الموبايل، فهتفضل زي ما هي على الموقع.</li>}
              {plan.pretestDiffer > 0 && <li>• {plan.pretestDiffer} قراءة Pretest مختلفة عن اللي على الموقع، هتفضل قراءة الموقع.</li>}
              {plan.unknown > 0 && <li>• {plan.unknown} مش موجودة في الرسمة دي.</li>}
            </ul>

            <button
              type="button"
              disabled={!changes || busy !== null}
              onClick={() => void apply()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {busy === "apply" && <Loader2 className="h-4 w-4 animate-spin" />}
              {changes ? `انقل ${changes} تعديل على الموقع` : "مفيش حاجة جديدة تتنقل"}
            </button>
          </div>
        )}

        {done && (
          <div className="mt-4 rounded-xl bg-emerald-50 px-4 py-4 text-center text-emerald-800">
            <CheckCircle2 className="mx-auto h-8 w-8" />
            <p className="mt-2 font-bold">اتنقلت البيانات ✓</p>
            <p className="mt-1 text-sm">
              {done.cores.length} عمارة · {done.installs.length} بوكس/كابل · {done.pretest.length} قراءة Pretest
            </p>
            <button type="button" onClick={onClose} className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">
              تمام
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
