// Reads the tables, trees and checklists of a raw Lighthouse report as redacted lines of text.
// Their shape depends on the audit, so every field is checked. Unknown shapes are left out, not guessed.
import { redactText, redactUrl } from "@lagball/contracts";

export interface AuditDetails {
  /** One line for each row, with the values as Lighthouse labels them. */
  readonly rows: readonly string[];
  /** The addresses, selectors and code places that the rows name. */
  readonly places: readonly string[];
}

interface Column {
  readonly key?: string | null;
  readonly label?: unknown;
  readonly valueType?: string;
  readonly subItemsHeading?: { readonly key?: string; readonly valueType?: string };
}
type Fields = Record<string, unknown>;
/** Where the lines of one audit are collected. */
interface Found {
  readonly rows: string[];
  readonly places: Set<string>;
}

const MAX_ROWS = 20;
const MAX_SUB_ROWS = 5;
const MAX_DEPTH = 8;
const NOT_TEXT = new Set(["thumbnail", "screenshot"]);

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isUrl = (value: string) => /^(https?|data|blob):/.test(value);
const clean = (value: string) =>
  (isUrl(value) ? redactUrl(value) : redactText(value)).replace(/\s+/g, " ").trim().slice(0, 500);
const textOf = (fields: Fields, key: string) => (typeof fields[key] === "string" ? clean(fields[key]) : "");

function codePlace(value: Fields): string {
  // Failed loads come with line 0 and column 0, which is not a place in any code.
  const at = ({ line, column }: Fields) =>
    typeof line === "number" && typeof column === "number" && line + column > 0 ? `:${line + 1}:${column + 1}` : "";
  const { original } = value;
  const source =
    isFields(original) && typeof original.file === "string"
      ? ` (from the source map: ${clean(original.file)}${at(original)})`
      : "";
  return `${textOf(value, "url")}${at(value)}${source}`;
}

function cellText(value: unknown, valueType: string, places: Set<string>): string {
  if (typeof value === "number") {
    if (valueType === "bytes") return `${Math.round(value)} bytes`;
    if (valueType === "ms" || valueType === "timespanMs") return `${Math.round(value)} ms`;
    return String(Number(value.toFixed(4)));
  }
  if (typeof value === "string") {
    const text = clean(value);
    if (isUrl(value)) places.add(text);
    return text;
  }
  if (!isFields(value)) return "";
  if (value.type === "node") {
    const selector = textOf(value, "selector");
    const snippet = textOf(value, "snippet");
    if (selector) places.add(`Selector ${selector}`);
    return [selector && `selector ${selector}`, snippet && `HTML ${snippet}`, textOf(value, "explanation")]
      .filter(Boolean)
      .join("; ");
  }
  if (value.type === "source-location") {
    const place = codePlace(value);
    if (place) places.add(place);
    return place;
  }
  return cellText(value.value ?? value.text ?? value.url, valueType, places);
}

function addRow(row: Fields, columns: readonly Column[], { rows, places }: Found): void {
  const cells = (from: Fields, sub: boolean) =>
    columns.flatMap((column) => {
      const { key, valueType = "" } = (sub ? column.subItemsHeading : column) ?? {};
      if (!key || NOT_TEXT.has(valueType)) return [];
      const text = cellText(from[key], valueType, places);
      const label = !sub && typeof column.label === "string" && column.label ? `${column.label}: ` : "";
      return text ? [`${label}${text}`] : [];
    });
  const nested = isFields(row.subItems) && Array.isArray(row.subItems.items) ? row.subItems.items : [];
  const details = nested
    .filter(isFields)
    .slice(0, MAX_SUB_ROWS)
    .map((item) => cells(item, true).join(" "));
  const line = [...cells(row, false), ...details].filter(Boolean).join(" | ");
  if (line) rows.push(line);
}

/** Requests that wait for each other, each with the ones before it. */
function addChains(chains: unknown, before: readonly string[], found: Found): void {
  if (!isFields(chains) || before.length >= MAX_DEPTH) return;
  for (const link of Object.values(chains).filter(isFields)) {
    const url = textOf(link, "url");
    const { navStartToEndTime: end } = link;
    const chain = [...before, `${url}${typeof end === "number" ? ` (done after ${Math.round(end)} ms)` : ""}`];
    if (url) found.places.add(url);
    if (isFields(link.children) && Object.keys(link.children).length) addChains(link.children, chain, found);
    else found.rows.push(chain.join(" -> "));
  }
}

function collect(details: unknown, found: Found, depth = 0): void {
  if (depth > MAX_DEPTH) return;
  if (Array.isArray(details)) {
    for (const part of details) collect(part, found, depth + 1);
    return;
  }
  if (!isFields(details)) return;
  const { type, headings, items, value } = details;
  if (type === "node") {
    const text = cellText(details, "", found.places);
    if (text) found.rows.push(text);
  } else if (type === "network-tree") {
    addChains(details.chains, [], found);
  } else if (type === "checklist" && isFields(items)) {
    for (const check of Object.values(items).filter(isFields)) {
      if (check.value === false) found.rows.push(`Not met: ${textOf(check, "label")}`);
    }
  } else if (Array.isArray(headings) && Array.isArray(items)) {
    for (const row of items.filter(isFields)) addRow(row, headings as Column[], found);
  } else {
    collect(items ?? value, found, depth + 1);
  }
}

/** What each audit without a full score lists, by audit id. */
export function auditDetails(raw: string): Map<string, AuditDetails> {
  const { audits } = JSON.parse(raw) as {
    audits: Record<string, { id: string; score: number | null; details?: unknown }>;
  };
  return new Map(
    Object.values(audits)
      .filter((a) => a.score !== null && a.score < 1)
      .map((a) => {
        const found: Found = { rows: [], places: new Set() };
        collect(a.details, found);
        return [a.id, { rows: found.rows.slice(0, MAX_ROWS), places: [...found.places].slice(0, MAX_ROWS) }];
      }),
  );
}
