// Compositor frame evidence from a trace. Separate from the page's requestAnimationFrame cadence.
import type { PageMark, RenderingView } from "@lagball/contracts";
import { type RawEvent, traceEvents } from "./events.ts";
import type { TraceIndex } from "./trace.ts";

export interface FrameIndex {
  readonly begins: readonly number[];
  readonly draws: readonly number[];
  readonly drops: readonly number[];
}

/** Times in ms from the recording start, for the layer tree with the most frames. */
export function indexFrames(json: string, startSeconds: number): FrameIndex {
  const trees = new Map<string, { begins: number[]; draws: number[]; drops: number[] }>();
  const listOf = { BeginFrame: "begins", DrawFrame: "draws", DroppedFrame: "drops" } as const;
  for (const event of traceEvents(json) as (RawEvent & { args?: { layerTreeId?: unknown } })[]) {
    const list = listOf[event.name as keyof typeof listOf];
    if (!list || typeof event.ts !== "number") continue;
    const key = `${event.pid}:${event.args?.layerTreeId}`;
    const tree = trees.get(key) ?? { begins: [], draws: [], drops: [] };
    tree[list].push((event.ts - startSeconds * 1e6) / 1000);
    trees.set(key, tree);
  }
  const main = [...trees.values()].sort((a, b) => b.begins.length - a.begins.length)[0];
  const ascending = (list: number[] | undefined) => (list ?? []).sort((a, b) => a - b);
  return { begins: ascending(main?.begins), draws: ascending(main?.draws), drops: ascending(main?.drops) };
}

function refreshInterval(begins: readonly number[]): number | null {
  // Pauses between animations are not refresh intervals.
  const gaps = begins
    .slice(1)
    .map((t, i) => t - (begins[i] as number))
    .filter((gap) => gap > 1 && gap < 100);
  if (gaps.length < 10) return null;
  return gaps.sort((a, b) => a - b)[gaps.length >> 1] as number;
}

const WINDOW_MS = 500;

/** Session windows as defined for CLS: gaps under 1 s, at most 5 s long, recent input excluded. */
export function largestShiftWindow(shifts: readonly PageMark[]): number {
  let best = 0;
  let sum = 0;
  let first = Number.NEGATIVE_INFINITY;
  let last = Number.NEGATIVE_INFINITY;
  for (const shift of shifts) {
    if (shift.hadRecentInput) continue;
    const at = shift.t / 1000;
    if (at - last >= 1000 || at - first >= 5000) {
      sum = 0;
      first = at;
    }
    sum += shift.value ?? 0;
    last = at;
    best = Math.max(best, sum);
  }
  return best;
}

export function renderingView(
  frames: FrameIndex,
  index: TraceIndex,
  marks: readonly PageMark[],
  slowFactor: number,
): RenderingView {
  const { begins, draws, drops } = frames;
  const refreshMs = refreshInterval(begins);
  const slow: RenderingView["slow"] = [];
  const fps: RenderingView["fps"] = [];
  if (refreshMs !== null) {
    let begin = 0;
    draws.forEach((draw, i) => {
      const previous = draws[i - 1];
      if (previous === undefined) return;
      while (begin < begins.length && (begins[begin] as number) <= previous) begin++;
      const requested = begins[begin];
      if (requested === undefined || requested > draw) return;
      // Idle time before the frame was requested does not count.
      const startMs = Math.max(previous, requested - refreshMs);
      if (draw - startMs > slowFactor * refreshMs) slow.push({ startMs, durationMs: draw - startMs });
    });
    const expected = WINDOW_MS / refreshMs;
    const perWindow = (list: readonly number[]) => {
      const counts = new Map<number, number>();
      for (const t of list) counts.set(Math.floor(t / WINDOW_MS), (counts.get(Math.floor(t / WINDOW_MS)) ?? 0) + 1);
      return counts;
    };
    const drawn = perWindow(draws);
    for (const [window, count] of perWindow(begins)) {
      // A window that asked for few frames says nothing about smoothness.
      if (count >= expected / 2) {
        fps.push({ startMs: window * WINDOW_MS, fps: ((drawn.get(window) ?? 0) * 1000) / WINDOW_MS });
      }
    }
  }
  const work = new Map<string, RenderingView["work"][number]>();
  for (const { category, durationMs } of index.slices) {
    if (!["style", "layout", "paint", "composite"].includes(category)) continue;
    const entry = work.get(category) ?? { category, count: 0, totalMs: 0, longestMs: 0 };
    entry.count++;
    entry.totalMs += durationMs;
    entry.longestMs = Math.max(entry.longestMs, durationMs);
    work.set(category, entry);
  }
  const shifts = marks.filter((m) => m.kind === "layout-shift");
  const limitations = [
    "Frames are compositor frames of this browser window, not what a physical display showed.",
    "Style, layout and paint times are for the page's main thread. Raster and GPU work is not included.",
  ];
  if (refreshMs === null)
    limitations.unshift("Too few frames to estimate the refresh interval, so slow frames are unknown.");
  return {
    refreshMs,
    drawn: draws.length,
    dropped: drops.length,
    slow,
    slowFactor,
    droppedAtMs: drops.slice(0, 5000),
    fps,
    work: [...work.values()],
    shifts,
    cls: largestShiftWindow(shifts),
    limitations,
  };
}
