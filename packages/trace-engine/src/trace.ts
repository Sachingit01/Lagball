// Parses Chrome trace events for the renderer main thread and answers range queries.
import { LagballError, type Slice, type SliceCategory, type TraceView } from "@lagball/contracts";
import { type RawEvent, traceEvents } from "./events.ts";

const CATEGORY: Readonly<Record<string, SliceCategory>> = {
  RunTask: "task",
  "ThreadControllerImpl::RunTask": "task",
  EvaluateScript: "scripting",
  FunctionCall: "scripting",
  TimerFire: "scripting",
  FireAnimationFrame: "scripting",
  FireIdleCallback: "scripting",
  RunMicrotasks: "scripting",
  XHRReadyStateChange: "scripting",
  "V8.Execute": "scripting",
  "v8.run": "scripting",
  EventDispatch: "input",
  ParseHTML: "parse",
  ParseAuthorStyleSheet: "parse",
  "v8.compile": "parse",
  UpdateLayoutTree: "style",
  RecalculateStyles: "style",
  Layout: "layout",
  PrePaint: "paint",
  Paint: "paint",
  PaintImage: "paint",
  RasterTask: "paint",
  CompositeLayers: "composite",
  Commit: "composite",
  Layerize: "composite",
  MajorGC: "gc",
  MinorGC: "gc",
};

export interface TraceIndex {
  /** Sorted by start time. */
  readonly slices: readonly Slice[];
  readonly maxDurationMs: number;
  readonly endMs: number;
  readonly skippedEvents: number;
}

const key = (event: RawEvent) => `${event.pid}:${event.tid}`;

function mainThread(events: readonly RawEvent[]): string {
  const mains = new Map<string, number>();
  for (const e of events) if (e.name === "thread_name" && e.args?.name === "CrRendererMain") mains.set(key(e), 0);
  for (const e of events) {
    const count = mains.get(key(e));
    if (count !== undefined) mains.set(key(e), count + 1);
  }
  const busiest = [...mains].sort((a, b) => b[1] - a[1])[0];
  if (!busiest) throw new LagballError("unsupported", "Trace has no renderer main thread");
  return busiest[0];
}

/** O(n log n) in the number of events. startSeconds is the recording start on the trace clock. */
export function indexTrace(json: string, startSeconds: number): TraceIndex {
  const events = traceEvents(json);
  const thread = mainThread(events);
  const origin = startSeconds * 1e6;

  const slices: Slice[] = [];
  const open: { name: string; ts: number }[] = [];
  let skipped = 0;
  const add = (name: string, ts: number, dur: number) => {
    const category = name.startsWith("V8.GC") ? "gc" : (CATEGORY[name] ?? "other");
    slices.push({ startMs: (ts - origin) / 1000, durationMs: dur / 1000, depth: 0, category, name, count: 1 });
  };
  const ordered = events
    .filter((e) => key(e) === thread && (e.ph === "X" || e.ph === "B" || e.ph === "E"))
    .sort((a, b) => Number(a.ts) - Number(b.ts));
  for (const e of ordered) {
    const { name, ts, dur } = e;
    if (typeof ts !== "number" || typeof name !== "string") skipped++;
    else if (e.ph === "B") open.push({ name, ts });
    else if (e.ph === "E") {
      const at = open.findLastIndex((begin) => begin.name === name);
      const begin = at < 0 ? undefined : open.splice(at, 1)[0];
      if (begin) add(name, begin.ts, ts - begin.ts);
      else skipped++;
    } else if (typeof dur === "number" && dur >= 0) add(name, ts, dur);
    else skipped++;
  }
  skipped += open.length;

  slices.sort((a, b) => a.startMs - b.startMs || b.durationMs - a.durationMs);
  const ends: number[] = [];
  let maxDurationMs = 0;
  let endMs = 0;
  for (const slice of slices) {
    while (ends.length && (ends.at(-1) as number) <= slice.startMs) ends.pop();
    slice.depth = ends.length;
    ends.push(slice.startMs + slice.durationMs);
    maxDurationMs = Math.max(maxDurationMs, slice.durationMs);
    endMs = Math.max(endMs, slice.startMs + slice.durationMs);
  }
  return { slices, maxDurationMs, endMs, skippedEvents: skipped };
}

function lowerBound(slices: readonly Slice[], startMs: number): number {
  let low = 0;
  let high = slices.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((slices[mid] as Slice).startMs < startMs) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** Visible slices; runs narrower than resolutionMs at one depth are merged. O(log n + k). */
export function queryTrace(index: TraceIndex, fromMs: number, toMs: number, resolutionMs: number): TraceView {
  const out: Slice[] = [];
  const merged: (Slice | undefined)[] = [];
  const longTasks: TraceView["longTasks"] = [];
  let blockingMs = 0;
  for (let i = lowerBound(index.slices, fromMs - index.maxDurationMs); i < index.slices.length; i++) {
    const slice = index.slices[i] as Slice;
    if (slice.startMs > toMs) break;
    if (slice.startMs + slice.durationMs < fromMs) continue;
    if (slice.depth === 0 && slice.category === "task" && slice.durationMs > 50) {
      longTasks.push({ startMs: slice.startMs, durationMs: slice.durationMs });
      blockingMs += slice.durationMs - 50;
    }
    if (slice.durationMs >= resolutionMs) {
      out.push(slice);
      continue;
    }
    const bucket = merged[slice.depth];
    if (bucket && slice.startMs - bucket.startMs < resolutionMs) {
      bucket.durationMs = slice.startMs + slice.durationMs - bucket.startMs;
      bucket.count++;
      bucket.name = `${bucket.count} events`;
    } else {
      const next = { ...slice };
      merged[slice.depth] = next;
      out.push(next);
    }
  }
  return { startMs: 0, endMs: index.endMs, slices: out, longTasks, blockingMs, skippedEvents: index.skippedEvents };
}
