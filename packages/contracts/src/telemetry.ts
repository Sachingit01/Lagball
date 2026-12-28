// Live measurements (Phase 04). Times are microseconds from recording start.
import { z } from "zod";

export const VITAL_NAMES = ["TTFB", "FCP", "LCP", "CLS", "INP"] as const;
export const VitalName = z.enum(VITAL_NAMES);
export type VitalName = z.infer<typeof VitalName>;

export const Vital = z.object({
  name: VitalName,
  value: z.number().nonnegative(),
  rating: z.enum(["good", "needs-improvement", "poor"]),
  t: z.number(),
  /** Lab values may still change while the page is alive. */
  quality: z.literal("provisional"),
  attribution: z.record(z.string(), z.union([z.string(), z.number()])),
});
export type Vital = z.infer<typeof Vital>;

export const METRIC_UNITS = {
  "js-heap-used": "bytes",
  "dom-nodes": "count",
  "task-occupancy": "ratio",
  "raf-cadence": "fps",
} as const;
export type MetricName = keyof typeof METRIC_UNITS;
export const MetricName = z.enum(Object.keys(METRIC_UNITS) as [MetricName, ...MetricName[]]);

export const Sample = z.object({ t: z.number(), name: MetricName, value: z.number() });
export type Sample = z.infer<typeof Sample>;

/** x, y, width, height in CSS pixels of the viewport. */
export const Rect = z.tuple([z.number(), z.number(), z.number(), z.number()]);
export type Rect = z.infer<typeof Rect>;

export const PageMark = z.object({
  t: z.number(),
  kind: z.enum(["longtask", "layout-shift", "navigation", "dom-content-loaded", "load"]),
  durationUs: z.number().nonnegative(),
  value: z.number().optional(),
  hadRecentInput: z.boolean().optional(),
  detail: z.string().optional(),
  /** Elements that moved, for layout shifts. They are the victims, not necessarily the cause. */
  moved: z.array(z.object({ node: z.string(), before: Rect, after: Rect })).optional(),
  viewport: z.object({ width: z.number(), height: z.number(), dpr: z.number() }).optional(),
});
export type PageMark = z.infer<typeof PageMark>;

export const ConsoleEntry = z.object({ t: z.number(), level: z.string(), text: z.string() });
export type ConsoleEntry = z.infer<typeof ConsoleEntry>;

export const Telemetry = z.object({
  vitals: z.array(Vital),
  samples: z.array(Sample),
  marks: z.array(PageMark),
  console: z.array(ConsoleEntry),
  /** Items discarded because a bounded buffer was full. */
  dropped: z.number(),
  unsupported: z.array(z.string()),
  clockUncertaintyUs: z.number(),
});
export type Telemetry = z.infer<typeof Telemetry>;
export const emptyTelemetry = (): Telemetry => ({
  vitals: [],
  samples: [],
  marks: [],
  console: [],
  dropped: 0,
  unsupported: [],
  clockUncertaintyUs: 0,
});
