import type { PageMark } from "@lagball/contracts";
import { describe, expect, test } from "vitest";
import { indexFrames, largestShiftWindow, renderingView } from "./frames.ts";

const empty = { slices: [], endMs: 0, longTasks: [] } as unknown as Parameters<typeof renderingView>[1];
const shift = (atMs: number, value: number, hadRecentInput = false): PageMark => ({
  kind: "layout-shift",
  t: atMs * 1000,
  durationUs: 0,
  value,
  hadRecentInput,
});

/** 120 Hz display, one drawn frame per refresh except for the given refreshes. */
function trace(skipped: readonly number[]) {
  const event = (name: string, ms: number) => ({ name, pid: 1, ts: 1e6 + ms * 1000, args: { layerTreeId: 1 } });
  const traceEvents = Array.from({ length: 120 }, (_, i) => i).flatMap((i) => [
    event("BeginFrame", i * 8.33),
    event(skipped.includes(i) ? "DroppedFrame" : "DrawFrame", i * 8.33 + 2),
  ]);
  return JSON.stringify({ traceEvents });
}

describe("frames", () => {
  test("slow frames are relative to the measured refresh interval", () => {
    const view = renderingView(indexFrames(trace([50, 51, 52]), 1), empty, [], 1.5);
    expect(view.refreshMs).toBeCloseTo(8.33, 2);
    expect(view).toMatchObject({ drawn: 117, dropped: 3 });
    expect(view.slow).toHaveLength(1);
    expect(view.slow[0]?.durationMs).toBeCloseTo(8.33 * 4, 1);
    expect(renderingView(indexFrames(trace([50, 51, 52]), 1), empty, [], 5).slow).toEqual([]);
  });

  test("a static page has unknown smoothness, not perfect smoothness", () => {
    const view = renderingView(indexFrames('{"traceEvents":[]}', 1), empty, [], 1.5);
    expect(view.refreshMs).toBeNull();
    expect(view.fps).toEqual([]);
    expect(view.limitations[0]).toContain("Too few frames");
  });

  test("layout shift windows: recent input excluded, 1 s gap, 5 s cap", () => {
    expect(largestShiftWindow([shift(0, 0.1), shift(500, 0.1), shift(900, 0.5, true)])).toBeCloseTo(0.2);
    expect(largestShiftWindow([shift(0, 0.1), shift(1500, 0.15)])).toBeCloseTo(0.15);
    expect(largestShiftWindow(Array.from({ length: 12 }, (_, i) => shift(i * 900, 0.1)))).toBeCloseTo(0.6);
  });
});
