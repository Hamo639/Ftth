import type { Report, Severity } from "@/lib/api";

const SEVERITIES: Severity[] = ["error", "warning", "info"];

const SEVERITY_STYLE: Record<Severity, string> = {
  error: "border-red-500/40 bg-red-500/10 text-red-300",
  warning: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  info: "border-sky-500/40 bg-sky-500/10 text-sky-300",
};

function Stat({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div className={`rounded-xl border p-4 ${className}`}>
      <p className="text-xs uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value.toLocaleString()}</p>
    </div>
  );
}

export default function ReportSummary({ report }: { report: Report }) {
  const { summary } = report;
  const rules = Object.entries(summary.by_rule).sort(([, a], [, b]) => b - a);

  return (
    <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-left">
      <p className="text-sm text-slate-500">Report for</p>
      <p className="truncate font-medium text-slate-100" title={report.source}>
        {report.source}
      </p>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-5">
        <Stat label="Devices" value={summary.devices} className="border-slate-700 text-slate-100" />
        <Stat label="Buildings" value={summary.buildings} className="border-slate-700 text-slate-100" />
        {SEVERITIES.map((s) => (
          <Stat key={s} label={s} value={summary.by_severity[s] ?? 0} className={SEVERITY_STYLE[s]} />
        ))}
      </div>

      <h3 className="mt-8 text-sm font-medium text-slate-400">Issues by rule</h3>
      <ul className="mt-3 divide-y divide-slate-800">
        {rules.map(([rule, n]) => (
          <li key={rule} className="flex justify-between py-2 text-sm">
            <span className="font-mono text-slate-300">{rule}</span>
            <span className="text-slate-400">{n.toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
