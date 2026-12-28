import { describe, expect, test } from "vitest";
import { aggregateCpu, type CpuProfile, decodeProfile } from "./cpu.ts";
import { indexTrace, queryTrace } from "./trace.ts";

const meta = { ph: "M", name: "thread_name", pid: 1, tid: 2, args: { name: "CrRendererMain" } };
const x = (name: string, ts: number, dur: number) => ({ ph: "X", name, pid: 1, tid: 2, ts, dur });

describe("trace", () => {
  const events = [
    meta,
    x("RunTask", 1_000_000, 80_000),
    x("FunctionCall", 1_010_000, 20_000),
    { ph: "B", name: "Layout", pid: 1, tid: 2, ts: 1_040_000 },
    { ph: "E", name: "Layout", pid: 1, tid: 2, ts: 1_045_000 },
    { ph: "E", name: "Paint", pid: 1, tid: 2, ts: 1_046_000 },
    { ph: "X", name: "Broken", pid: 1, tid: 2, ts: 1_050_000 },
    x("RunTask", 1_100_000, 100),
    x("RunTask", 1_100_200, 100),
    x("Elsewhere", 1_000_000, 5),
  ];
  const index = indexTrace(JSON.stringify({ traceEvents: events }), 1);

  test("nests, pairs and counts malformed events", () => {
    expect(index.slices.slice(0, 4).map((s) => [s.name, s.depth, s.category])).toEqual([
      ["RunTask", 0, "task"],
      ["Elsewhere", 1, "other"],
      ["FunctionCall", 1, "scripting"],
      ["Layout", 1, "layout"],
    ]);
    expect(index.skippedEvents).toBe(2);
  });

  test("long tasks, blocking time and level of detail", () => {
    const view = queryTrace(index, 0, 1000, 1);
    expect(view.longTasks).toEqual([{ startMs: 0, durationMs: 80 }]);
    expect(view.blockingMs).toBe(30);
    expect(view.slices.find((s) => s.count === 2)?.name).toBe("2 events");
    expect(queryTrace(index, 50, 60, 0).slices.map((s) => s.name)).toEqual(["RunTask"]);
  });

  test("invalid input fails loudly", () => {
    expect(() => indexTrace('{"traceEvents":[', 0)).toThrow("not valid JSON");
    expect(() => indexTrace("[]", 0)).toThrow("main thread");
  });
});

describe("cpu", () => {
  const frame = (functionName: string) => ({ functionName, url: "", lineNumber: 0, columnNumber: 0 });
  const profile: CpuProfile = {
    nodes: [
      { id: 1, callFrame: frame("(root)"), children: [2] },
      { id: 2, callFrame: frame("a"), children: [3] },
      { id: 3, callFrame: frame("a"), children: [4] },
      { id: 4, callFrame: frame("b") },
    ],
    startTime: 1_000_000,
    endTime: 1_000_060,
    samples: [2, 4, 3],
    timeDeltas: [10, 30, -10],
  };

  test("self and total time with recursion and out-of-order samples", () => {
    const view = aggregateCpu(decodeProfile(profile, 1));
    const byName = new Map(view.functions.map((f) => [f.name, f]));
    expect(view.sampledMs).toBeCloseTo(0.05);
    expect(byName.get("a")?.totalMs).toBeCloseTo(0.05);
    expect(byName.get("a")?.selfMs).toBeCloseTo(0.03);
    expect(byName.get("b")?.selfMs).toBeCloseTo(0.02);
    expect(view.tree[0]?.children[0]?.children[0]?.name).toBe("b");
    expect(view.chart.map((s) => [s.name, s.depth])).toEqual([
      ["a", 0],
      ["a", 1],
      ["b", 2],
    ]);
  });
});
