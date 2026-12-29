// Trace, CPU and findings shapes (Phases 06 and 07).
import { z } from "zod";

export const SLICE_CATEGORIES = [
  "task",
  "scripting",
  "parse",
  "style",
  "layout",
  "paint",
  "composite",
  "input",
  "gc",
  "other",
] as const;
export type SliceCategory = (typeof SLICE_CATEGORIES)[number];

export const Slice = z.object({
  startMs: z.number(),
  durationMs: z.number(),
  depth: z.number(),
  category: z.enum(SLICE_CATEGORIES),
  name: z.string(),
  /** More than 1 when narrow slices were merged for the requested resolution. */
  count: z.number(),
});
export type Slice = z.infer<typeof Slice>;

export const TraceView = z.object({
  startMs: z.number(),
  endMs: z.number(),
  slices: z.array(Slice),
  longTasks: z.array(z.object({ startMs: z.number(), durationMs: z.number() })),
  /** Sum of max(0, duration - 50 ms) over long tasks in the queried range. Not Lighthouse TBT. */
  blockingMs: z.number(),
  skippedEvents: z.number(),
});
export type TraceView = z.infer<typeof TraceView>;

export const CpuFunction = z.object({
  key: z.string(),
  name: z.string(),
  url: z.string(),
  line: z.number(),
  column: z.number(),
  selfMs: z.number(),
  totalMs: z.number(),
  callers: z.array(z.object({ name: z.string(), selfMs: z.number() })),
});
export type CpuFunction = z.infer<typeof CpuFunction>;

export interface CallNode {
  readonly name: string;
  readonly url: string;
  readonly line: number;
  readonly selfMs: number;
  readonly totalMs: number;
  readonly children: readonly CallNode[];
}
export const CallNode: z.ZodType<CallNode> = z.lazy(() =>
  z.object({
    name: z.string(),
    url: z.string(),
    line: z.number(),
    selfMs: z.number(),
    totalMs: z.number(),
    children: z.array(CallNode),
  }),
);

export const CpuView = z.object({
  sampleCount: z.number(),
  sampledMs: z.number(),
  functions: z.array(CpuFunction),
  tree: z.array(CallNode),
  /** Chronological flame chart segments. */
  chart: z.array(z.object({ startMs: z.number(), durationMs: z.number(), depth: z.number(), name: z.string() })),
});
export type CpuView = z.infer<typeof CpuView>;

export const Finding = z.object({
  ruleId: z.string(),
  ruleVersion: z.number(),
  severity: z.enum(["critical", "warning", "info"]),
  title: z.string(),
  detail: z.string(),
  /** measured: observed in this session. modelled: an audit estimate. */
  basis: z.enum(["measured", "modelled"]),
  confidence: z.enum(["high", "medium", "low"]),
  evidence: z.array(z.object({ source: z.string(), ref: z.string(), startMs: z.number().nullable() })),
  fix: z.string(),
  verify: z.string(),
});
export type Finding = z.infer<typeof Finding>;

export const ISSUE_LEVELS = ["critical", "high", "medium", "low"] as const;
/** One finding, written out for a person or an AI assistant that has the source code but not Lagball. */
export const Issue = z.object({
  /** The rule of the finding behind it. */
  ruleId: z.string(),
  title: z.string(),
  level: z.enum(ISSUE_LEVELS),
  /** Markdown with the evidence, the location, the fix and how to check it. */
  body: z.string(),
});
export type Issue = z.infer<typeof Issue>;
export const IssueReport = z.object({
  /** Markdown about the page and the conditions, the same for every issue. */
  context: z.string(),
  issues: z.array(Issue),
});
export type IssueReport = z.infer<typeof IssueReport>;

export const AuditThrottling = z.strictObject({
  /** simulate: Lighthouse models the slowdown. devtools: Chrome applies it. provided: no throttling. */
  method: z.enum(["simulate", "devtools", "provided"]),
  /** Null keeps the values that Lighthouse uses for the form factor. */
  custom: z
    .strictObject({
      latencyMs: z.number().min(0).max(5000),
      downloadKbps: z.number().min(1).max(1_000_000),
      uploadKbps: z.number().min(1).max(1_000_000),
      cpuSlowdown: z.number().min(1).max(20),
    })
    .nullable(),
});
export type AuditThrottling = z.infer<typeof AuditThrottling>;

/** What Lighthouse expects from fixing one audit. */
export const Opportunity = z.object({
  savingsMs: z.number().nullable(),
  savingsBytes: z.number().nullable(),
  /** Estimated savings by metric, such as LCP. CLS has no unit, the others are milliseconds. */
  metrics: z.record(z.string(), z.number()),
  items: z.array(z.object({ what: z.string(), wastedMs: z.number().nullable(), wastedBytes: z.number().nullable() })),
});
export type Opportunity = z.infer<typeof Opportunity>;

export const AuditSummary = z.object({
  lighthouseVersion: z.string(),
  url: z.string(),
  formFactor: z.string(),
  throttlingMethod: z.string(),
  /** The values behind the method, when they are not the ones of Lighthouse. */
  throttlingValues: z.string().optional(),
  warnings: z.array(z.string()),
  runtimeError: z.string().nullable(),
  categories: z.array(z.object({ id: z.string(), title: z.string(), score: z.number().nullable() })),
  audits: z.array(
    z.object({
      id: z.string(),
      category: z.string(),
      title: z.string(),
      score: z.number().nullable(),
      mode: z.string(),
      displayValue: z.string(),
      description: z.string(),
      numericValue: z.number().nullable(),
      /** Missing in audits made before this was read from the report. */
      opportunity: Opportunity.optional(),
    }),
  ),
  axe: z
    .object({
      version: z.string(),
      violations: z.array(
        z.object({
          id: z.string(),
          impact: z.string(),
          help: z.string(),
          helpUrl: z.string(),
          nodes: z.array(z.string()),
          /** What axe says is wrong with each node. Missing in audits made before this was kept. */
          reasons: z.array(z.string()).optional(),
        }),
      ),
      incomplete: z.number(),
      passes: z.number(),
    })
    .nullable(),
  axeError: z.string().nullable(),
  /** Missing in audits made before comparisons existed. */
  browser: z.string().optional(),
  host: z.string().optional(),
});
export type AuditSummary = z.infer<typeof AuditSummary>;
