// Self-contained report page: no scripts, no external assets, every value escaped.
import type { Stats, Unit } from "@lagball/contracts";
import type { Report } from "./model.ts";

class Html {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}
type Value = Html | string | number | readonly Html[];
const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ENTITIES[char] as string);
const render = (value: Value): string =>
  value instanceof Html
    ? value.text
    : typeof value === "object"
      ? value.map((v) => v.text).join("")
      : escapeHtml(String(value));
/** Interpolated strings are always escaped; only nested html`` output is inserted as markup. */
const html = (parts: TemplateStringsArray, ...values: Value[]) =>
  new Html(parts.reduce((out, part, i) => out + part + (i < values.length ? render(values[i] as Value) : ""), ""));
const NOTHING = html``;

export function formatValue(value: number | null, unit: Unit): string {
  if (value === null) return "n/a";
  switch (unit) {
    case "ms":
      return `${Math.round(value)} ms`;
    case "bytes":
      return `${(value / 1024).toFixed(1)} KB`;
    case "ratio":
      return value.toFixed(3);
    default:
      return String(Math.round(value * 100) / 100);
  }
}

const list = (items: readonly string[]) => html`<ul>${items.map((item) => html`<li>${item}</li>`)}</ul>`;
const table = (
  caption: string,
  heads: readonly string[],
  rows: readonly (readonly Value[])[],
) => html`<div class="scroll"><table>
<caption>${caption}</caption>
<thead><tr>${heads.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead>
<tbody>${rows.map((row) => html`<tr>${row.map((cell) => html`<td>${cell}</td>`)}</tr>`)}</tbody>
</table></div>`;

const range = (stats: Stats | null, unit: Unit) =>
  stats
    ? `${formatValue(stats.median, unit)} (${formatValue(stats.min, unit)} to ${formatValue(stats.max, unit)}, ${stats.runs} run${stats.runs === 1 ? "" : "s"})`
    : "not measured";

function comparison(report: Report): Html {
  const { comparison: c } = report;
  if (!c) return NOTHING;
  return html`<h2>Comparison</h2>
${c.warnings.length ? list(c.warnings) : NOTHING}
${
  c.mismatches.length
    ? table(
        "Conditions that differ",
        ["Condition", "Baseline", "Candidate"],
        c.mismatches.map((m) => [m.key, m.baseline, m.candidate]),
      )
    : html`<p>All recorded conditions match${c.intended ? `, except ${c.intended}, which was changed on purpose` : ""}.</p>`
}
${table(
  "Metrics, median and range",
  ["Metric", "Baseline", "Candidate", "Change", "Verdict", "Why"],
  c.metrics.map((m) => [
    `${m.label}${m.basis === "modelled" ? " (modelled)" : ""}`,
    range(m.baseline, m.unit),
    range(m.candidate, m.unit),
    m.absolute === null
      ? "n/a"
      : `${m.absolute > 0 ? "+" : ""}${formatValue(m.absolute, m.unit)}${m.relative === null ? "" : ` (${(m.relative * 100).toFixed(1)}%)`}`,
    html`<strong class="${m.verdict}">${m.verdict}</strong>`,
    m.reason,
  ]),
)}
${table(
  "Resources that changed (first 40)",
  ["Resource", "Type", "Change", "Decoded before", "Decoded after"],
  c.resources
    .slice(0, 40)
    .map((r) => [
      r.url,
      r.type,
      r.change,
      formatValue(r.baseline?.decodedBytes ?? null, "bytes"),
      formatValue(r.candidate?.decodedBytes ?? null, "bytes"),
    ]),
)}
${
  c.functions.length
    ? table(
        "Functions whose sampled self time changed",
        ["Function", "File", "Before", "After"],
        c.functions
          .slice(0, 20)
          .map((f) => [f.name, f.url, formatValue(f.baselineMs, "ms"), formatValue(f.candidateMs, "ms")]),
      )
    : NOTHING
}`;
}

export function renderHtml(report: Report): string {
  const { sessions } = report;
  const conditions = sessions.at(-1)?.session.conditions;
  const page = html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lagball report: ${report.project}</title>
<style>
:root { color-scheme: light; }
body { font: 15px/1.5 system-ui, sans-serif; color: #15202a; background: #fff; max-width: 1100px; margin: 0 auto; padding: 24px; }
h1 { font-size: 24px; margin: 0 0 4px; } h2 { font-size: 18px; margin: 32px 0 8px; } h3 { font-size: 15px; margin: 16px 0 4px; }
.scroll { overflow-x: auto; margin: 12px 0; }
table { border-collapse: collapse; width: 100%; font-size: 13px; } caption { text-align: left; font-weight: 600; padding: 4px 0; }
th, td { text-align: left; vertical-align: top; border-bottom: 1px solid #cbd4dc; padding: 5px 8px; overflow-wrap: anywhere; }
th { color: #4d5f6e; } td { font-variant-numeric: tabular-nums; }
.improved, .pass { color: #23752a; } .regressed, .fail { color: #b3261e; } .warn, .inconclusive, .incomplete { color: #8f5200; }
.detail { white-space: pre-wrap; overflow-wrap: anywhere; }
@media print { body { padding: 0; } tr, h2, h3 { break-inside: avoid; } h2, h3 { break-after: avoid; } }
</style>
</head>
<body>
<main>
<h1>Lagball performance report</h1>
<p>${report.project}, generated ${report.generatedAt}</p>
<h2>Sessions</h2>
${table(
  "Recorded sessions",
  ["Started", "Role", "Label", "Release", "State", "Incomplete data"],
  sessions.map(({ session, role, partial }) => [
    session.createdAt,
    role,
    session.label || "(none)",
    session.release || "(none)",
    session.state,
    partial.length ? partial.join("; ") : "none reported",
  ]),
)}
${conditions ? table("Conditions of the last session", ["Setting", "Value"], Object.entries(conditions)) : NOTHING}
${
  report.comparison
    ? comparison(report)
    : html`<h2>Metrics</h2>${table(
        "Values per session",
        ["Session", "Metric", "Value", "Basis"],
        sessions.flatMap(({ session, metrics }) =>
          metrics.map((m) => [session.createdAt, m.name, formatValue(m.value, m.unit), m.basis]),
        ),
      )}`
}
${
  report.budgets.length
    ? html`<h2>Budgets</h2>${table(
        "Budget results",
        ["Budget", "Outcome", "Actual", "Warn", "Fail", "Detail"],
        report.budgets.map((b) => {
          const limit = (v: number) => (b.budget.kind === "relative" ? `${v * 100}% worse` : formatValue(v, b.unit));
          return [
            b.budget.name,
            html`<strong class="${b.outcome}">${b.outcome}</strong>`,
            formatValue(b.actual, b.unit),
            limit(b.budget.warn),
            limit(b.budget.fail),
            b.detail,
          ];
        }),
      )}`
    : NOTHING
}
<h2>Findings</h2>
${
  report.findings.length
    ? report.findings.map(
        (f) => html`<section><h3>${f.severity.toUpperCase()}: ${f.title}</h3>
<p class="detail">${f.detail}</p>
<p>${f.basis === "measured" ? "Measured" : "Audit model estimate"}, confidence ${f.confidence}, rule ${f.ruleId} v${f.ruleVersion}, ${f.evidence.length} evidence item(s).</p>
<p><strong>Fix:</strong> ${f.fix} <strong>Check:</strong> ${f.verify}</p></section>`,
      )
    : html`<p>No rule fired. That does not prove the page has no problems.</p>`
}
<h2>Largest requests</h2>
${table(
  "By decoded size, newest session",
  ["URL", "Type", "Status", "Transferred", "Decoded"],
  report.largestRequests.map((r) => [
    r.url,
    r.type,
    r.status ?? "n/a",
    formatValue(r.encodedBytes, "bytes"),
    formatValue(r.decodedBytes, "bytes"),
  ]),
)}
${
  sessions.some((s) => s.annotations.length)
    ? html`<h2>Annotations</h2>${list(
        sessions.flatMap((s) => s.annotations.map((a) => `${Math.round(a.startMs)} ms: ${a.text}`)),
      )}`
    : NOTHING
}
<h2>How to retest</h2>
${list(report.retest)}
<h2>Limitations</h2>
${list(report.limitations)}
</main>
</body>
</html>`;
  return page.text;
}
