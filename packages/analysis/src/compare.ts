// Baseline against candidate. Medians of repeated runs, with practical thresholds and a noise check.
import {
  type Comparison,
  type CpuFunction,
  type Metric,
  type MetricDelta,
  metricDefinition,
  type NetworkRequest,
  type ResourceDelta,
  type Stats,
} from "@lagball/contracts";
import { median, statsOf } from "./stats.ts";

export const MIN_RUNS = 3;

export interface Run {
  readonly metrics: readonly Metric[];
  readonly requests: readonly NetworkRequest[];
  readonly functions: readonly CpuFunction[];
  readonly conditions: Readonly<Record<string, string>> | null;
  readonly partial: boolean;
}

function judge(
  name: string,
  baseline: Stats | null,
  candidate: Stats | null,
  comparable: boolean,
): Pick<MetricDelta, "verdict" | "reason"> {
  if (!baseline || !candidate) {
    return { verdict: "unavailable", reason: `Not measured in the ${baseline ? "candidate" : "baseline"}` };
  }
  if (!comparable) return { verdict: "inconclusive", reason: "Conditions differ" };
  const { better, practical } = metricDefinition(name);
  const delta = candidate.median - baseline.median;
  const size = Math.abs(delta);
  if (size === 0 || size < practical.absolute || size < Math.abs(baseline.median) * practical.relative) {
    return { verdict: "unchanged", reason: "Below the practical threshold" };
  }
  if (baseline.runs < MIN_RUNS || candidate.runs < MIN_RUNS) {
    return { verdict: "inconclusive", reason: `Needs at least ${MIN_RUNS} runs on each side` };
  }
  const noise = 2 * Math.max(baseline.mad, candidate.mad);
  if (size <= noise) return { verdict: "inconclusive", reason: "Within the variation between runs" };
  const improved = better === "lower" ? delta < 0 : delta > 0;
  return {
    verdict: improved ? "improved" : "regressed",
    reason: "Beyond the practical threshold and twice the typical deviation",
  };
}

function compareMetrics(baseline: readonly Run[], candidate: readonly Run[], comparable: boolean): MetricDelta[] {
  const collect = (runs: readonly Run[]) => {
    const values = new Map<string, { metric: Metric; values: number[] }>();
    for (const metric of runs.flatMap((r) => r.metrics)) {
      const entry = values.get(metric.name) ?? { metric, values: [] };
      entry.values.push(metric.value);
      values.set(metric.name, entry);
    }
    return values;
  };
  const [before, after] = [collect(baseline), collect(candidate)];
  return [...new Set([...before.keys(), ...after.keys()])].map((name) => {
    const { metric } = (before.get(name) ?? after.get(name)) as { metric: Metric };
    const a = statsOf(before.get(name)?.values ?? []);
    const b = statsOf(after.get(name)?.values ?? []);
    const absolute = a && b ? b.median - a.median : null;
    return {
      name,
      label: metricDefinition(name).label,
      unit: metric.unit,
      basis: metric.basis,
      baseline: a,
      candidate: b,
      absolute,
      relative: absolute === null || !a || a.median === 0 ? null : absolute / a.median,
      ...judge(name, a, b, comparable),
    };
  });
}

/** Host and path. A build hash in the file name is masked so that a rebuilt file is the same resource. */
export function resourceIdentity(url: string): string {
  if (!URL.canParse(url)) return url;
  const { host, pathname, protocol } = new URL(url);
  if (protocol === "data:" || protocol === "blob:") return `${protocol} resource`;
  return `${host}${pathname.replace(/([.-])(?=[\w-]*\d)[\w-]{8,}(?=\.\w+$)/, "$1*")}`;
}

interface Seen {
  type: string;
  transfer: number[];
  decoded: number[];
  duration: number[];
  cache: string | null;
  runs: number;
}

function resourcesOf(runs: readonly Run[]): Map<string, Seen> {
  const out = new Map<string, Seen>();
  for (const { requests } of runs) {
    for (const [identity, list] of Map.groupBy(requests, (r) => resourceIdentity(r.url))) {
      const first = list[0] as NetworkRequest;
      const seen = out.get(identity) ?? {
        type: first.type,
        transfer: [],
        decoded: [],
        duration: [],
        cache: null,
        runs: 0,
      };
      seen.runs++;
      seen.cache = first.cache;
      const total = (pick: (r: NetworkRequest) => number | null) => {
        const known = list.map(pick).filter((v) => v !== null);
        return known.length ? known.reduce((n, v) => n + v, 0) : null;
      };
      const push = (target: number[], value: number | null) => {
        if (value !== null) target.push(value);
      };
      push(
        seen.transfer,
        total((r) => r.encodedBytes),
      );
      push(
        seen.decoded,
        total((r) => r.decodedBytes),
      );
      push(seen.duration, first.endMs === null ? null : first.endMs - first.startMs);
      out.set(identity, seen);
    }
  }
  return out;
}

function compareResources(baseline: readonly Run[], candidate: readonly Run[]): ResourceDelta[] {
  const middle = (values: number[]) => (values.length ? median(values) : null);
  const side = (seen: Seen | undefined) =>
    seen
      ? {
          transferBytes: middle(seen.transfer),
          decodedBytes: middle(seen.decoded),
          durationMs: middle(seen.duration),
          cache: seen.cache,
          runs: seen.runs,
        }
      : null;
  const differs = (a: number | null, b: number | null, absolute: number, relative: number) =>
    a !== null && b !== null && Math.abs(a - b) > absolute && Math.abs(a - b) > Math.abs(a) * relative;
  const [before, after] = [resourcesOf(baseline), resourcesOf(candidate)];
  const weight = (d: ResourceDelta) =>
    Math.abs((d.candidate?.decodedBytes ?? 0) - (d.baseline?.decodedBytes ?? 0)) +
    Math.abs((d.candidate?.durationMs ?? 0) - (d.baseline?.durationMs ?? 0));
  return [...new Set([...before.keys(), ...after.keys()])]
    .flatMap((url): ResourceDelta[] => {
      const a = side(before.get(url));
      const b = side(after.get(url));
      const type = (before.get(url) ?? after.get(url))?.type ?? "Other";
      if (!a || !b) return [{ url, type, change: a ? "removed" : "added", baseline: a, candidate: b }];
      const changed =
        differs(a.decodedBytes, b.decodedBytes, 1024, 0.02) ||
        differs(a.transferBytes, b.transferBytes, 1024, 0.05) ||
        differs(a.durationMs, b.durationMs, 50, 0.3) ||
        a.cache !== b.cache;
      return changed ? [{ url, type, change: "changed", baseline: a, candidate: b }] : [];
    })
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, 200);
}

function compareFunctions(baseline: readonly Run[], candidate: readonly Run[]): Comparison["functions"] {
  const collect = (runs: readonly Run[]) => {
    const out = new Map<string, { name: string; url: string; ms: number[] }>();
    for (const fn of runs.flatMap((r) => r.functions)) {
      // Line numbers move between builds, so identity is the name and the file.
      const key = `${fn.name} ${resourceIdentity(fn.url)}`;
      const entry = out.get(key) ?? { name: fn.name, url: resourceIdentity(fn.url), ms: [] };
      entry.ms.push(fn.selfMs);
      out.set(key, entry);
    }
    return out;
  };
  const [before, after] = [collect(baseline), collect(candidate)];
  return [...new Set([...before.keys(), ...after.keys()])]
    .map((key) => {
      const a = before.get(key);
      const b = after.get(key);
      const { name, url } = (a ?? b) as { name: string; url: string };
      return { name, url, baselineMs: a ? median(a.ms) : null, candidateMs: b ? median(b.ms) : null };
    })
    .filter((f) => Math.abs((f.candidateMs ?? 0) - (f.baselineMs ?? 0)) >= 5)
    .sort(
      (a, b) =>
        Math.abs((b.candidateMs ?? 0) - (b.baselineMs ?? 0)) - Math.abs((a.candidateMs ?? 0) - (a.baselineMs ?? 0)),
    )
    .slice(0, 50);
}

/** `intended` is the condition an experiment changed on purpose; it does not make runs incomparable. */
export function compareRuns(baseline: readonly Run[], candidate: readonly Run[], intended: string | null): Comparison {
  const warnings: string[] = [];
  const values = (runs: readonly Run[], key: string) =>
    [...new Set(runs.map((r) => r.conditions?.[key] ?? "unknown"))].sort().join(" | ");
  const keys = new Set([...baseline, ...candidate].flatMap((r) => Object.keys(r.conditions ?? {})));
  const mismatches = [...keys]
    .map((key) => ({ key, baseline: values(baseline, key), candidate: values(candidate, key) }))
    // A side that mixes values is also a mismatch, even when both sides mix the same ones.
    .filter((m) => m.key !== intended && (m.baseline !== m.candidate || m.baseline.includes(" | ")));
  if ([...baseline, ...candidate].some((r) => !r.conditions)) {
    mismatches.push({ key: "conditions", baseline: values(baseline, "kind"), candidate: values(candidate, "kind") });
    warnings.push("At least one session has no recorded conditions.");
  }
  const comparable = mismatches.length === 0;
  if (!comparable) warnings.push("Conditions differ, so no change is judged as an improvement or a regression.");
  if (Math.min(baseline.length, candidate.length) < MIN_RUNS) {
    warnings.push(`Fewer than ${MIN_RUNS} runs on a side: differences can be noise. Prefer 5 or more.`);
  }
  if ([...baseline, ...candidate].some((r) => r.partial)) warnings.push("At least one session is a partial recording.");
  return {
    comparable,
    mismatches,
    intended,
    warnings,
    metrics: compareMetrics(baseline, candidate, comparable),
    resources: compareResources(baseline, candidate),
    functions: compareFunctions(baseline, candidate),
  };
}
