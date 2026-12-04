import { useMemo, useState } from "react";
import { MapPin, Search } from "lucide-react";
import type { Issue, Report, Severity } from "@/lib/api";

const PAGE = 200;
const SEVERITIES: Severity[] = ["error", "warning", "info"];
const BADGE: Record<Severity, string> = {
  error: "bg-red-500/15 text-red-300 ring-red-500/30",
  warning: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  info: "bg-sky-500/15 text-sky-300 ring-sky-500/30",
};

function fixText(issue: Issue): string | null {
  const fix = issue.fix as { attrib?: string; value?: string } | null;
  return fix?.attrib ? `${fix.attrib} → ${fix.value}` : null;
}

export default function IssuesView({ report, onShowOnMap }: { report: Report; onShowOnMap: (handle: string) => void }) {
  const [severity, setSeverity] = useState<Severity | "all">("all");
  const [rule, setRule] = useState("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);

  const onMap = useMemo(
    () => new Set([...report.map.devices.map((d) => d.handle), ...report.map.buildings.map((b) => b.handle)]),
    [report.map],
  );
  const rules = useMemo(() => Object.keys(report.summary.by_rule).sort(), [report.summary.by_rule]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return report.issues.filter(
      (i) =>
        (severity === "all" || i.severity === severity) &&
        (rule === "all" || i.rule === rule) &&
        (!q || i.message.toLowerCase().includes(q)),
    );
  }, [report.issues, severity, rule, query]);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-800 p-4">
        <div className="flex gap-1">
          {(["all", ...SEVERITIES] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setSeverity(s);
                setLimit(PAGE);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs capitalize transition ${
                severity === s ? "bg-slate-700 text-white" : "text-slate-400 hover:bg-slate-800"
              }`}
            >
              {s}{" "}
              <span className="text-slate-500">
                {s === "all" ? report.summary.issues : (report.summary.by_severity[s] ?? 0)}
              </span>
            </button>
          ))}
        </div>

        <select
          value={rule}
          onChange={(e) => {
            setRule(e.target.value);
            setLimit(PAGE);
          }}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-200"
        >
          <option value="all">All rules</option>
          {rules.map((r) => (
            <option key={r} value={r}>
              {r} ({report.summary.by_rule[r]})
            </option>
          ))}
        </select>

        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
            placeholder="Search issues (e.g. X74, H2L1B3, B-0968)"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
          />
        </div>
        <p className="text-xs text-slate-500">{filtered.length.toLocaleString()} shown</p>
      </div>

      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
          <tr className="border-b border-slate-800">
            <th className="px-4 py-2 font-medium">Severity</th>
            <th className="px-4 py-2 font-medium">Rule</th>
            <th className="px-4 py-2 font-medium">Message</th>
            <th className="px-4 py-2 font-medium">Suggested fix</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody>
          {filtered.slice(0, limit).map((issue, i) => {
            const target = issue.handles.find((h) => onMap.has(h));
            return (
              <tr key={`${issue.rule}-${i}`} className="border-b border-slate-800/60 hover:bg-slate-800/40">
                <td className="px-4 py-2">
                  <span className={`rounded px-2 py-0.5 text-xs ring-1 ${BADGE[issue.severity]}`}>{issue.severity}</span>
                </td>
                <td className="px-4 py-2 font-mono text-xs text-slate-400">{issue.rule}</td>
                <td className="px-4 py-2 text-slate-200">{issue.message}</td>
                <td className="px-4 py-2 font-mono text-xs text-emerald-300">{fixText(issue) ?? ""}</td>
                <td className="px-4 py-2 text-right">
                  {target && (
                    <button
                      type="button"
                      onClick={() => onShowOnMap(target)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-cyan-400 hover:bg-cyan-500/10"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      Map
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {filtered.length > limit && (
        <div className="p-4 text-center">
          <button
            type="button"
            onClick={() => setLimit((n) => n + PAGE)}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
          >
            Show {Math.min(PAGE, filtered.length - limit)} more
          </button>
        </div>
      )}
      {filtered.length === 0 && <p className="p-6 text-center text-sm text-slate-500">No issues match.</p>}
    </div>
  );
}
