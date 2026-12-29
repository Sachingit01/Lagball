// Metric catalogue, comparisons and budgets (Phase 08).
import { z } from "zod";
import { Id, Name, Timestamp } from "./entities.ts";

export const Unit = z.enum(["ms", "bytes", "count", "score", "ratio"]);
export type Unit = z.infer<typeof Unit>;

export interface MetricDefinition {
  readonly label: string;
  readonly unit: Unit;
  readonly better: "lower" | "higher";
  /** A difference below either limit is not treated as a real change. */
  readonly practical: { readonly absolute: number; readonly relative: number };
}
const ms = (label: string, absolute: number): MetricDefinition => ({
  label,
  unit: "ms",
  better: "lower",
  practical: { absolute, relative: 0.1 },
});
const bytes = (label: string): MetricDefinition => ({
  label,
  unit: "bytes",
  better: "lower",
  practical: { absolute: 5 * 1024, relative: 0.02 },
});
const count = (label: string, absolute = 1): MetricDefinition => ({
  label,
  unit: "count",
  better: "lower",
  practical: { absolute, relative: 0.02 },
});
const score = (label: string): MetricDefinition => ({
  label,
  unit: "score",
  better: "higher",
  practical: { absolute: 3, relative: 0 },
});

/** The practical thresholds are Lagball defaults, not a standard. */
export const METRICS = {
  TTFB: ms("TTFB", 50),
  FCP: ms("FCP", 50),
  LCP: ms("LCP", 100),
  INP: ms("INP", 20),
  CLS: { label: "CLS", unit: "ratio", better: "lower", practical: { absolute: 0.01, relative: 0.1 } },
  "long-task-excess": ms("Long task time beyond 50 ms", 30),
  "long-tasks": count("Long tasks"),
  requests: count("Requests"),
  "failed-requests": count("Failed requests"),
  "third-party-requests": count("Third-party requests"),
  "transfer-bytes": bytes("Transferred"),
  "script-bytes": bytes("Script, decoded"),
  "image-bytes": bytes("Images, decoded"),
  "js-heap-used": { ...bytes("JS heap at the end"), practical: { absolute: 512 * 1024, relative: 0.1 } },
  "dom-nodes": count("DOM nodes at the end", 50),
  "dropped-frames": count("Dropped frames", 3),
  "slow-frames": count("Slow frames", 3),
  "unused-script-ratio": {
    label: "Script not executed in this scenario",
    unit: "ratio",
    better: "lower",
    practical: { absolute: 0.05, relative: 0.05 },
  },
  "lighthouse-performance": score("Lighthouse performance"),
  "lighthouse-accessibility": score("Lighthouse accessibility"),
  "lighthouse-best-practices": score("Lighthouse best practices"),
  "lighthouse-seo": score("Lighthouse SEO"),
  "lighthouse-tbt": ms("Lighthouse TBT (modelled)", 50),
  "lighthouse-lcp": ms("Lighthouse LCP (modelled)", 150),
} as const satisfies Record<string, MetricDefinition>;
export type KnownMetric = keyof typeof METRICS;

/** Named journey segments are measured per scenario, so they are not in the table. */
export const MEASURE_PREFIX = "measure:";
export const isMetricName = (name: string) => Object.hasOwn(METRICS, name) || /^measure:.{1,80}$/.test(name);
export function metricDefinition(name: string): MetricDefinition {
  if (Object.hasOwn(METRICS, name)) return METRICS[name as KnownMetric];
  return ms(name.slice(MEASURE_PREFIX.length), 30);
}

export const MetricId = z.string().refine(isMetricName, "Unknown metric");
export const Metric = z.object({
  name: MetricId,
  value: z.number(),
  unit: Unit,
  /** modelled: a Lighthouse estimate, never mixed with observed values. */
  basis: z.enum(["measured", "modelled"]),
});
export type Metric = z.infer<typeof Metric>;
export const SessionMetric = Metric.extend({ sessionId: Id });
export type SessionMetric = z.infer<typeof SessionMetric>;

export const Stats = z.object({
  runs: z.number(),
  median: z.number(),
  min: z.number(),
  max: z.number(),
  /** Median absolute deviation. */
  mad: z.number(),
  values: z.array(z.number()),
});
export type Stats = z.infer<typeof Stats>;

export const MetricDelta = z.object({
  name: z.string(),
  label: z.string(),
  unit: Unit,
  basis: Metric.shape.basis,
  baseline: Stats.nullable(),
  candidate: Stats.nullable(),
  absolute: z.number().nullable(),
  /** Null when the baseline is zero or missing. */
  relative: z.number().nullable(),
  verdict: z.enum(["improved", "regressed", "unchanged", "inconclusive", "unavailable"]),
  reason: z.string(),
});
export type MetricDelta = z.infer<typeof MetricDelta>;

const ResourceSide = z.object({
  transferBytes: z.number().nullable(),
  decodedBytes: z.number().nullable(),
  durationMs: z.number().nullable(),
  cache: z.string().nullable(),
  /** In how many of the runs the resource was seen. */
  runs: z.number(),
});
export const ResourceDelta = z.object({
  url: z.string(),
  type: z.string(),
  change: z.enum(["added", "removed", "changed"]),
  baseline: ResourceSide.nullable(),
  candidate: ResourceSide.nullable(),
});
export type ResourceDelta = z.infer<typeof ResourceDelta>;

export const Comparison = z.object({
  comparable: z.boolean(),
  /** Conditions that differ, other than the one an experiment changed on purpose. */
  mismatches: z.array(z.object({ key: z.string(), baseline: z.string(), candidate: z.string() })),
  intended: z.string().nullable(),
  warnings: z.array(z.string()),
  metrics: z.array(MetricDelta),
  resources: z.array(ResourceDelta),
  functions: z.array(
    z.object({
      name: z.string(),
      url: z.string(),
      baselineMs: z.number().nullable(),
      candidateMs: z.number().nullable(),
    }),
  ),
});
export type Comparison = z.infer<typeof Comparison>;

export const BudgetFields = z
  .strictObject({
    name: Name,
    metric: z.union([MetricId, z.enum(["resource-bytes", "resource-count"])]),
    /** Only for resource-* metrics. */
    resourceType: z.string().max(40).nullable(),
    urlContains: z.string().max(300).nullable(),
    /** relative: allowed change against the baseline median, 0.1 is 10%. */
    kind: z.enum(["absolute", "relative"]),
    warn: z.number(),
    fail: z.number(),
    missing: z.enum(["incomplete", "fail"]),
  })
  .refine(
    (b) => (better(b.metric) === "lower" || b.kind === "relative" ? b.fail >= b.warn : b.fail <= b.warn),
    "The fail limit must be at least as far out as the warning limit",
  );
export type BudgetFields = z.infer<typeof BudgetFields>;
export function better(metric: string): "lower" | "higher" {
  return isMetricName(metric) ? metricDefinition(metric).better : "lower";
}
export const Budget = z.object({ ...BudgetFields.shape, id: Id, projectId: Id });
export type Budget = z.infer<typeof Budget>;

export const BudgetResult = z.object({
  budget: z.object(BudgetFields.shape),
  outcome: z.enum(["pass", "warn", "fail", "incomplete"]),
  actual: z.number().nullable(),
  unit: Unit,
  runs: z.number(),
  detail: z.string(),
});
export type BudgetResult = z.infer<typeof BudgetResult>;

export const RunGroup = z.object({
  id: Id,
  projectId: Id,
  name: Name,
  kind: z.enum(["repeat", "experiment"]),
  /** The single setting an experiment changes. */
  variable: z.string().nullable(),
  createdAt: Timestamp,
});
export type RunGroup = z.infer<typeof RunGroup>;

/** Example presets. They are starting points, not a standard. */
export const BUDGET_PRESETS: readonly BudgetFields[] = [
  ["LCP up to 2.5 s", "LCP", 2500, 4000],
  ["CLS up to 0.1", "CLS", 0.1, 0.25],
  ["INP up to 200 ms", "INP", 200, 500],
  ["Script up to 500 KB decoded", "script-bytes", 500 * 1024, 1000 * 1024],
  ["Up to 80 requests", "requests", 80, 150],
].map(([name, metric, warn, fail]) => ({
  name: name as string,
  metric: metric as string,
  resourceType: null,
  urlContains: null,
  kind: "absolute",
  warn: warn as number,
  fail: fail as number,
  missing: "incomplete",
}));
