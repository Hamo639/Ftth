"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarRange, FileDiff, Loader2, Receipt, X } from "lucide-react";
import type { Report } from "@/lib/api";
import type { CoreEntry } from "@/lib/cores";
import type { Install } from "@/lib/installs";
import {
  carryWork,
  type CompareResult,
  compareDrawings,
  compareExcel,
  type DrawingSettings,
  loadSettings,
  saveBlob,
  saveSettings,
  statementExcel,
  weeklyExcel,
} from "@/lib/siteTools";

export type ToolTab = "compare" | "statement" | "weekly";

interface SiteToolsProps {
  tab: ToolTab;
  report: Report;
  drawingId: string | null | undefined;
  cores: Record<string, CoreEntry>;
  installs: Record<string, Install>;
  pretest: unknown;
  getFile: () => Promise<File>;
  onClose: () => void;
}

const TABS: { id: ToolTab; label: string; icon: typeof FileDiff }[] = [
  { id: "compare", label: "نسخة جديدة من الرسمة", icon: FileDiff },
  { id: "statement", label: "المستخلص", icon: Receipt },
  { id: "weekly", label: "التقرير الأسبوعي", icon: CalendarRange },
];
const base = (n: string) => n.replace(/\.dxf$/i, "");
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function SiteTools(props: SiteToolsProps) {
  const [tab, setTab] = useState<ToolTab>(props.tab);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center sm:p-4" onClick={props.onClose}>
      <div dir="rtl" className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 px-3 pt-3">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex shrink-0 items-center gap-2 rounded-t-lg border-b-2 px-3 py-2.5 text-sm font-semibold transition ${
                tab === id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
          <button type="button" onClick={props.onClose} className="mr-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">
          {tab === "compare" && <Compare {...props} />}
          {tab === "statement" && <Statement {...props} />}
          {tab === "weekly" && <Weekly {...props} />}
        </div>
      </div>
    </div>
  );
}

function Note({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "red" | "green" | "amber" }) {
  const c = { slate: "bg-slate-50 text-slate-600", red: "bg-red-50 text-red-700", green: "bg-emerald-50 text-emerald-800", amber: "bg-amber-50 text-amber-800" }[tone];
  return <p className={`rounded-lg px-3 py-2 text-sm leading-6 ${c}`}>{children}</p>;
}

function Btn({ busy, children, onClick, light, disabled }: { busy?: boolean; children: React.ReactNode; onClick: () => void; light?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={busy || disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50 ${
        light ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50" : "bg-blue-600 text-white hover:bg-blue-700"
      }`}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" />} {children}
    </button>
  );
}

// ------------------------------------------------------------------ compare a new version
function Compare({ report, drawingId, cores, installs, getFile }: SiteToolsProps) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<"cmp" | "xl" | "carry" | null>(null);
  const [res, setRes] = useState<CompareResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onlyAffected, setOnlyAffected] = useState(false);
  const [carried, setCarried] = useState<string | null>(null);

  async function run(f: File) {
    setFile(f);
    setRes(null);
    setCarried(null);
    setError(null);
    setBusy("cmp");
    try {
      setRes(await compareDrawings(await getFile(), f, cores, installs));
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(null);
    }
  }
  const removed = useMemo(() => new Set((res?.changes ?? []).filter((c) => c.kind.endsWith("removed")).map((c) => c.key)), [res]);
  const list = (res?.changes ?? []).filter((c) => !onlyAffected || c.affected);

  return (
    <div className="space-y-4">
      <Note>
        ارفع النسخة الجديدة من الرسمة اللي وصلتك من التصميم. هتشوف كل اللي اتغير: بوكسات اتضافت أو اتشالت أو اتنقلت، أطوال كابلات، عماير وأدوار —
        واللي ليه شغل متسجل عندك بيتعلّم. وبعدها تنقل شغلك على النسخة الجديدة في ضغطة.
      </Note>
      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-5 text-sm font-semibold hover:border-blue-400">
        {busy === "cmp" ? <Loader2 className="h-5 w-5 animate-spin text-blue-600" /> : <FileDiff className="h-5 w-5 text-blue-600" />}
        {file ? file.name : "اختار ملف الـ DXF الجديد"}
        <input type="file" accept=".dxf" className="hidden" onChange={(e) => e.target.files?.[0] && void run(e.target.files[0])} />
      </label>
      {error && <Note tone="red">{error}</Note>}
      {res && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["التغييرات", res.changes.length],
              ["فيها شغل متسجل", res.affected],
              ["بوكسات", `${res.boxes.old} → ${res.boxes.new}`],
              ["عماير", `${res.buildings.old} → ${res.buildings.new}`],
            ].map(([l, v]) => (
              <div key={l as string} className="rounded-xl border border-slate-200 p-3 text-center">
                <div className="text-xl font-bold text-slate-900" dir="ltr">
                  {v}
                </div>
                <div className="text-xs text-slate-500">{l}</div>
              </div>
            ))}
          </div>
          {res.changes.length === 0 ? (
            <Note tone="green">النسختين زي بعض: مفيش أي تغيير في البوكسات أو العماير.</Note>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input type="checkbox" checked={onlyAffected} onChange={(e) => setOnlyAffected(e.target.checked)} /> اللي فيه شغل متسجل بس
                </label>
                <Btn light busy={busy === "xl"} onClick={async () => {
                  setBusy("xl");
                  try { saveBlob(await compareExcel(await getFile(), file!, cores, installs), `${base(file!.name)}_changes.xlsx`); } catch (e) { setError(errText(e)); } finally { setBusy(null); }
                }}>⬇ Excel بالتغييرات</Btn>
              </div>
              <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-slate-100">
                    {list.slice(0, 400).map((c, k) => (
                      <tr key={k} className={c.affected ? "bg-red-50/50" : ""}>
                        <td className="px-3 py-2 font-semibold text-slate-500">{c.x}</td>
                        <td className="px-3 py-2">{c.label}</td>
                        <td className="px-3 py-2 font-bold" dir="ltr">{c.key}</td>
                        <td className="px-3 py-2 text-slate-500" dir="ltr">{String(c.old ?? "")} → {String(c.new ?? "")}</td>
                        <td className="px-3 py-2 text-xs font-semibold text-red-600">{c.affected ? "فيه شغل" : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
            <p className="text-sm font-semibold text-slate-800">انقل شغلك على النسخة الجديدة</p>
            <p className="mt-1 text-sm text-slate-600">
              هيتنقل {res.carry.buildings} عمارة و{res.carry.boxes} بوكس/كابل.
              {res.carry.boxes_lost + res.carry.buildings_lost > 0 && ` ${res.carry.boxes_lost + res.carry.buildings_lost} مش موجودين في النسخة الجديدة ومش هيتنقلوا.`}
              {" "}بعد النقل ارفع الملف الجديد من صفحة الرسومات عادي، هتلاقي شغلك عليه.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Btn busy={busy === "carry"} disabled={!drawingId} onClick={async () => {
                setBusy("carry");
                try { const r = await carryWork(drawingId!, file!, removed); setCarried(`اتنقل ${r.cores} عمارة · ${r.installs} بوكس · ${r.pretest} قراءة Pretest ✓`); }
                catch (e) { setError(errText(e)); } finally { setBusy(null); }
              }}>انقل الشغل</Btn>
              {carried && <span className="text-sm font-semibold text-emerald-700">{carried}</span>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ statement
const PRICE_FIELDS: [keyof NonNullable<DrawingSettings["prices"]>, string][] = [
  ["building", "عمارة خلصت كور"],
  ["core", "الكور الواحد"],
  ["fat", "بوكس FAT"],
  ["hub", "هاب"],
  ["closure", "كلوجر"],
  ["cable_m", "متر الكابل"],
];
function Statement({ report, drawingId, cores, installs, getFile }: SiteToolsProps) {
  const [settings, setSettings] = useState<DrawingSettings>({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<"save" | "xl" | null>(null);
  const [msg, setMsg] = useState<{ t: string; tone: "green" | "red" } | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(today);
  const xs = useMemo(() => [...new Set(report.map.devices.map((d) => d.xbox).filter((x) => /^X\d+$/.test(x)))].sort((a, b) => +a.slice(1) - +b.slice(1)), [report]);

  useEffect(() => {
    if (!drawingId) return;
    loadSettings(drawingId).then((s) => { setSettings(s); setLoaded(true); }).catch((e) => setMsg({ t: errText(e), tone: "red" }));
  }, [drawingId]);

  const setPrice = (k: string, v: string) => setSettings((s) => ({ ...s, prices: { ...(s.prices ?? {}), [k]: v === "" ? undefined : Number(v) } }));
  const setWho = (x: string, v: string) => setSettings((s) => ({ ...s, contractors: { ...(s.contractors ?? {}), [x]: v } }));
  const names = [...new Set(Object.values(settings.contractors ?? {}).filter(Boolean))];

  return (
    <div className="space-y-5">
      <Note>
        حط أسعار الوحدات مرة واحدة، وحدد كل X تبع أنهي مقاول. المستخلص بيحسب اللي انت استلمته في الفترة: العمارة بيوم ما الكور خلصت، والبوكس والكابل بآخر يوم اتعلّموا فيه «اتركب».
      </Note>
      {!drawingId && <Note tone="amber">الرسمة لسه مش متوصلة بقاعدة البيانات.</Note>}
      <section>
        <h3 className="mb-2 text-sm font-bold text-slate-800">أسعار الوحدات</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {PRICE_FIELDS.map(([k, label]) => (
            <label key={k} className="text-xs font-semibold text-slate-500">
              {label}
              <input type="number" min={0} step="any" dir="ltr" value={settings.prices?.[k] ?? ""} onChange={(e) => setPrice(k, e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900" />
            </label>
          ))}
        </div>
      </section>
      <section>
        <h3 className="mb-2 text-sm font-bold text-slate-800">المقاول لكل X</h3>
        <datalist id="contractors">{names.map((n) => <option key={n} value={n} />)}</datalist>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {xs.map((x) => (
            <label key={x} className="flex items-center gap-2 text-sm font-bold text-slate-700">
              <span className="w-10 shrink-0">{x}</span>
              <input list="contractors" value={settings.contractors?.[x] ?? ""} onChange={(e) => setWho(x, e.target.value)} placeholder="اسم المقاول"
                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm font-normal" />
            </label>
          ))}
        </div>
      </section>
      <div className="flex flex-wrap items-end gap-3">
        <Btn light busy={busy === "save"} disabled={!drawingId || !loaded} onClick={async () => {
          setBusy("save"); setMsg(null);
          try { await saveSettings(drawingId!, settings); setMsg({ t: "اتحفظت الأسعار والمقاولين ✓", tone: "green" }); } catch (e) { setMsg({ t: errText(e), tone: "red" }); } finally { setBusy(null); }
        }}>💾 احفظ</Btn>
        <label className="text-xs font-semibold text-slate-500">من<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-2 py-1.5 text-sm" /></label>
        <label className="text-xs font-semibold text-slate-500">لحد<input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-2 py-1.5 text-sm" /></label>
        <Btn busy={busy === "xl"} onClick={async () => {
          setBusy("xl"); setMsg(null);
          try {
            if (drawingId) await saveSettings(drawingId, settings);
            saveBlob(await statementExcel(await getFile(), cores, installs, settings, from, to), `${base(report.source)}_statement_${from}_${to}.xlsx`);
          } catch (e) { setMsg({ t: errText(e), tone: "red" }); } finally { setBusy(null); }
        }}>⬇ المستخلص Excel</Btn>
      </div>
      {msg && <Note tone={msg.tone}>{msg.t}</Note>}
    </div>
  );
}

// ------------------------------------------------------------------ weekly report
function Weekly({ report, cores, installs, pretest, getFile }: SiteToolsProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <Note>
        تقرير للإدارة: كل X وصلت لفين، اللي اتعمل الأسبوع ده، سرعة الشغل في آخر أسبوعين وتاريخ الخلوص المتوقع بالسرعة دي، ورسم بياني للتقدم أسبوع بأسبوع.
      </Note>
      <Btn busy={busy} onClick={async () => {
        setBusy(true); setError(null);
        try { saveBlob(await weeklyExcel(await getFile(), cores, installs, pretest), `${base(report.source)}_weekly_report.xlsx`); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
      }}>⬇ التقرير الأسبوعي Excel</Btn>
      {error && <Note tone="red">{error}</Note>}
    </div>
  );
}
