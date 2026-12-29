// Rendering, memory, coverage and page resource views (Phases 09A to 09C).
import { z } from "zod";
import { PageMark } from "./telemetry.ts";

export const RenderingView = z.object({
  /** Median interval between compositor BeginFrame events. Null when the trace has too few. */
  refreshMs: z.number().nullable(),
  drawn: z.number(),
  dropped: z.number(),
  /** Frames whose gap to the previous drawn frame exceeded slowFactor refresh intervals while frames were requested. */
  slow: z.array(z.object({ startMs: z.number(), durationMs: z.number() })),
  slowFactor: z.number(),
  droppedAtMs: z.array(z.number()),
  /** Drawn frames per second in half-second windows that requested frames. */
  fps: z.array(z.object({ startMs: z.number(), fps: z.number() })),
  work: z.array(z.object({ category: z.string(), count: z.number(), totalMs: z.number(), longestMs: z.number() })),
  shifts: z.array(PageMark),
  /** Largest session window of shifts without recent input (gap under 1 s, window up to 5 s). */
  cls: z.number(),
  limitations: z.array(z.string()),
});
export type RenderingView = z.infer<typeof RenderingView>;

export const Screenshot = z.object({
  atMs: z.number(),
  /** Viewport size in CSS pixels that the image covers. */
  width: z.number(),
  height: z.number(),
  jpegBase64: z.string(),
  /** Set for screenshots a journey step asked for. */
  label: z.string().optional(),
});
export type Screenshot = z.infer<typeof Screenshot>;

export const HeapGroup = z.object({
  constructorName: z.string(),
  count: z.number(),
  shallowBytes: z.number(),
  /** Largest retained size of a single member. Sums would count shared objects twice. */
  largestRetainedBytes: z.number(),
  largestId: z.number(),
});
export type HeapGroup = z.infer<typeof HeapGroup>;
export const HeapObject = z.object({
  id: z.number(),
  name: z.string(),
  type: z.string(),
  shallowBytes: z.number(),
  retainedBytes: z.number(),
  detached: z.boolean(),
});
export type HeapObject = z.infer<typeof HeapObject>;
export const HeapView = z.object({
  name: z.string(),
  fileBytes: z.number(),
  nodes: z.number(),
  edges: z.number(),
  totalBytes: z.number(),
  groups: z.array(HeapGroup),
  detached: z.array(HeapObject),
});
export type HeapView = z.infer<typeof HeapView>;
export const HeapDiff = z.object({
  bytes: z.number(),
  groups: z.array(
    z.object({ constructorName: z.string(), countDelta: z.number(), bytesDelta: z.number(), newObjects: z.number() }),
  ),
});
export type HeapDiff = z.infer<typeof HeapDiff>;
/** Growth that repeated. A cache behaves the same way, so this is a suspicion and not a verdict. */
export const LeakSuspect = z.object({
  constructorName: z.string(),
  /** Objects in each snapshot, oldest first. */
  counts: z.array(z.number()),
  bytesDelta: z.number(),
});
export type LeakSuspect = z.infer<typeof LeakSuspect>;
export const AllocationSite = z.object({
  name: z.string(),
  url: z.string(),
  line: z.number(),
  /** Estimate from sampled allocations that were still alive at stop. */
  liveBytes: z.number(),
});
export type AllocationSite = z.infer<typeof AllocationSite>;

export const OriginalPart = z.object({ source: z.string(), units: z.number(), usedUnits: z.number() });
export const CoverageEntry = z.object({
  id: z.string(),
  kind: z.enum(["js", "css"]),
  url: z.string(),
  /** Length in UTF-16 code units, the unit of every range. This is not a transfer size. */
  units: z.number(),
  utf8Bytes: z.number(),
  usedUnits: z.number(),
  used: z.array(z.tuple([z.number(), z.number()])),
  hasSource: z.boolean(),
  /** Split over original files, only after a source map was imported. */
  originals: z.array(OriginalPart).nullable(),
});
export type CoverageEntry = z.infer<typeof CoverageEntry>;
export const CoverageView = z.object({ entries: z.array(CoverageEntry), limitations: z.array(z.string()) });
export type CoverageView = z.infer<typeof CoverageView>;

export const PageResources = z.object({
  dom: z.object({
    elements: z.number(),
    maxDepth: z.number(),
    maxChildren: z.number(),
    maxChildrenAt: z.string(),
    subtrees: z.array(z.object({ path: z.string(), depth: z.number(), elements: z.number(), children: z.number() })),
    frames: z.number(),
  }),
  images: z.array(
    z.object({
      url: z.string(),
      naturalWidth: z.number(),
      naturalHeight: z.number(),
      width: z.number(),
      height: z.number(),
      loading: z.string(),
      fetchPriority: z.string(),
      responsive: z.boolean(),
      inViewport: z.boolean(),
    }),
  ),
  fonts: z.array(
    z.object({ family: z.string(), weight: z.string(), style: z.string(), display: z.string(), status: z.string() }),
  ),
  preloads: z.array(z.object({ url: z.string(), as: z.string() })),
  dpr: z.number(),
});
export type PageResources = z.infer<typeof PageResources>;

export const ResourceReport = z.object({
  page: PageResources.nullable(),
  parties: z.array(
    z.object({
      domain: z.string(),
      firstParty: z.boolean(),
      requests: z.number(),
      failed: z.number(),
      transferBytes: z.number(),
      decodedBytes: z.number(),
      /** Null unless a CPU profile was recorded. */
      cpuSelfMs: z.number().nullable(),
    }),
  ),
  unattributedCpuMs: z.number().nullable(),
});
export type ResourceReport = z.infer<typeof ResourceReport>;

export const BundleView = z.object({
  format: z.enum(["webpack", "esbuild", "rollup"]),
  chunks: z.array(
    z.object({
      name: z.string(),
      bytes: z.number(),
      modules: z.array(z.object({ name: z.string(), package: z.string().nullable(), bytes: z.number() })),
      /** URL of the observed request with the same file name, if any. */
      observedUrl: z.string().nullable(),
      observedTransferBytes: z.number().nullable(),
    }),
  ),
});
export type BundleView = z.infer<typeof BundleView>;
