// Source map v3 decoding, limited to what coverage and CPU positions need. Input is untrusted.
import { PulseError } from "@pulse/contracts";
import { z } from "zod";
import type { Range } from "./coverage.ts";

const SourceMap = z.object({
  version: z.literal(3),
  sources: z.array(z.string().nullable()).max(100_000),
  sourceRoot: z.string().optional(),
  mappings: z.string(),
});

const DIGITS = new Map(
  [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].map((char, value) => [char, value]),
);

function decodeVlq(segment: string): number[] {
  const out: number[] = [];
  let value = 0;
  let shift = 0;
  for (const char of segment) {
    const digit = DIGITS.get(char);
    if (digit === undefined || shift > 30) throw new PulseError("invalid_input", "Source map has invalid mappings");
    value += (digit & 31) * 2 ** shift;
    if (digit & 32) shift += 5;
    else {
      out.push(value % 2 ? -Math.floor(value / 2) : value / 2);
      value = 0;
      shift = 0;
    }
  }
  if (shift) throw new PulseError("invalid_input", "Source map has a truncated mapping");
  return out;
}

export interface Mapping {
  readonly line: number;
  readonly column: number;
  /** Null when the generated code has no original. */
  readonly source: string | null;
  readonly originalLine: number;
}

/** Names shown to the user only. They are never used as a path to read a file. */
const displayName = (root: string | undefined, source: string | null) =>
  `${root && source ? `${root.replace(/\/$/, "")}/` : ""}${source ?? "(unknown)"}`
    .replace(/^webpack:\/\/\/?/, "")
    .slice(0, 500);

export function parseSourceMap(json: string): Mapping[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (cause) {
    throw new PulseError("invalid_input", "Source map is not valid JSON", { cause });
  }
  const parsed = SourceMap.safeParse(raw);
  if (!parsed.success)
    throw new PulseError("invalid_input", "Not a version 3 source map (indexed maps are unsupported)");
  const { sources, sourceRoot, mappings } = parsed.data;
  const names = sources.map((s) => displayName(sourceRoot, s));
  const out: Mapping[] = [];
  let source = 0;
  let originalLine = 0;
  mappings.split(";").forEach((row, line) => {
    let column = 0;
    for (const segment of row ? row.split(",") : []) {
      const [columnDelta = 0, sourceDelta, lineDelta] = decodeVlq(segment);
      column += columnDelta;
      if (sourceDelta === undefined || lineDelta === undefined) {
        out.push({ line, column, source: null, originalLine: 0 });
        continue;
      }
      source += sourceDelta;
      originalLine += lineDelta;
      const name = names[source];
      if (name === undefined) throw new PulseError("invalid_input", "Source map refers to a source it does not list");
      out.push({ line, column, source: name, originalLine });
    }
  });
  return out;
}

/** Splits generated text over its original files. Each mapping covers the text up to the next one. */
export function splitBySource(
  text: string,
  mappings: readonly Mapping[],
  used: readonly Range[],
): { source: string; units: number; usedUnits: number }[] {
  const lineStarts = [0];
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) lineStarts.push(at + 1);
  const points = mappings
    .map((m) => ({ offset: (lineStarts[m.line] ?? Number.POSITIVE_INFINITY) + m.column, source: m.source }))
    .sort((a, b) => a.offset - b.offset);
  if (points.some((p) => p.offset > text.length)) {
    throw new PulseError("invalid_input", "Source map does not belong to this file: it points past the end");
  }
  const totals = new Map<string, { units: number; usedUnits: number }>();
  let rangeAt = 0;
  const usedWithin = (start: number, end: number) => {
    while (rangeAt < used.length && (used[rangeAt] as Range)[1] <= start) rangeAt++;
    let units = 0;
    for (let i = rangeAt; i < used.length && (used[i] as Range)[0] < end; i++) {
      const [from, to] = used[i] as Range;
      units += Math.max(0, Math.min(end, to) - Math.max(start, from));
    }
    return units;
  };
  const add = (source: string | null, start: number, end: number) => {
    if (end <= start) return;
    const name = source ?? "(no mapping)";
    const total = totals.get(name) ?? { units: 0, usedUnits: 0 };
    total.units += end - start;
    total.usedUnits += usedWithin(start, end);
    totals.set(name, total);
  };
  add(null, 0, points[0]?.offset ?? text.length);
  points.forEach((p, i) => {
    add(p.source, p.offset, points[i + 1]?.offset ?? text.length);
  });
  return [...totals].map(([source, t]) => ({ source, ...t })).sort((a, b) => b.units - a.units);
}
