import type { Report } from "./model.ts";

/** Quotes a field, and defuses text that a spreadsheet would run as a formula. */
export function csvField(value: string | number): string {
  if (typeof value === "number") return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function renderCsv(report: Report): string {
  const head = [
    "session",
    "started",
    "role",
    "label",
    "release",
    "state",
    "partial",
    "metric",
    "value",
    "unit",
    "basis",
  ];
  const rows = report.sessions.flatMap(({ session: s, role, metrics, partial }) =>
    metrics.map((m) => [
      s.id,
      s.createdAt,
      role,
      s.label,
      s.release,
      s.state,
      partial.length ? "yes" : "no",
      m.name,
      m.value,
      m.unit,
      m.basis,
    ]),
  );
  return `${[head, ...rows].map((row) => row.map(csvField).join(",")).join("\r\n")}\r\n`;
}
