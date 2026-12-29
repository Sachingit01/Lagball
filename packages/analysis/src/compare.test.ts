import type { Budget, Metric, NetworkRequest } from "@lagball/contracts";
import { describe, expect, test } from "vitest";
import { evaluateBudgets } from "./budgets.ts";
import { compareRuns, type Run, resourceIdentity } from "./compare.ts";

const conditions = { browser: "Chrome 1", device: "desktop" };
const metric = (name: string, value: number): Metric => ({ name, value, unit: "ms", basis: "measured" });
const request = (url: string, decodedBytes: number): NetworkRequest =>
  ({
    id: url,
    url,
    method: "GET",
    type: "Script",
    status: 200,
    state: "finished",
    startMs: 0,
    endMs: 10,
    phases: null,
    encodedBytes: decodedBytes,
    decodedBytes,
    protocol: "h2",
    mimeType: "text/javascript",
    cache: null,
    priority: null,
    finalPriority: null,
    initiator: null,
    redirectFrom: null,
    renderBlocking: null,
    error: null,
    requestHeaders: {},
    responseHeaders: {},
  }) as unknown as NetworkRequest;
const run = (values: Record<string, number>, extra: Partial<Run> = {}): Run => ({
  metrics: Object.entries(values).map(([name, value]) => metric(name, value)),
  requests: [],
  functions: [],
  conditions,
  partial: false,
  ...extra,
});
const runs = (name: string, values: number[]) => values.map((v) => run({ [name]: v }));
const verdict = (name: string, a: number[], b: number[]) => compareRuns(runs(name, a), runs(name, b), null).metrics[0];

describe("comparison", () => {
  test("direction follows the metric", () => {
    expect(verdict("LCP", [2000, 2010, 2020], [1000, 1010, 1020])).toMatchObject({
      verdict: "improved",
      absolute: -1000,
    });
    expect(verdict("LCP", [1000, 1010, 1020], [2000, 2010, 2020])?.verdict).toBe("regressed");
    expect(verdict("lighthouse-seo", [80, 80, 80], [95, 95, 95])?.verdict).toBe("improved");
  });

  test("small, noisy and few runs give no verdict", () => {
    expect(verdict("LCP", [1000, 1000, 1000], [1040, 1040, 1040])?.verdict).toBe("unchanged");
    expect(verdict("LCP", [500, 1000, 1500], [900, 1400, 1900])).toMatchObject({
      verdict: "inconclusive",
      reason: "Within the variation between runs",
    });
    expect(verdict("LCP", [1000], [3000])).toMatchObject({ verdict: "inconclusive" });
  });

  test("a zero or missing baseline has no relative change", () => {
    expect(verdict("CLS", [0, 0, 0], [0.2, 0.2, 0.2])).toMatchObject({ verdict: "regressed", relative: null });
    const missing = compareRuns([run({})], [run({ INP: 100 })], null).metrics[0];
    expect(missing).toMatchObject({ verdict: "unavailable", absolute: null, relative: null, baseline: null });
  });

  test("different conditions block verdicts, except the intended change", () => {
    const candidate = [1000, 1000, 1000].map((v) =>
      run({ LCP: v }, { conditions: { ...conditions, device: "mobile" } }),
    );
    const baseline = runs("LCP", [3000, 3000, 3000]);
    const blind = compareRuns(baseline, candidate, null);
    expect(blind.comparable).toBe(false);
    expect(blind.mismatches).toEqual([{ key: "device", baseline: "desktop", candidate: "mobile" }]);
    expect(blind.metrics[0]?.verdict).toBe("inconclusive");
    expect(compareRuns(baseline, candidate, "device").metrics[0]?.verdict).toBe("improved");
  });

  test("a side that mixes conditions, and unknown conditions, are not comparable", () => {
    const mixed = [run({ LCP: 1 }), run({ LCP: 1 }, { conditions: { ...conditions, browser: "Chrome 2" } })];
    expect(compareRuns(mixed, mixed, null).comparable).toBe(false);
    expect(compareRuns([run({}, { conditions: null })], [run({})], null).comparable).toBe(false);
  });

  test("resources match across build hashes and report added, removed and changed", () => {
    expect(resourceIdentity("https://a.test/app.3f9a2b1c.js?v=1")).toBe("a.test/app.*.js");
    expect(resourceIdentity("https://a.test/performance.js")).toBe("a.test/performance.js");
    const side = (...list: NetworkRequest[]) => [run({}, { requests: list })];
    const { resources } = compareRuns(
      side(request("https://a.test/app.3f9a2b1c.js", 500_000), request("https://a.test/old.js", 1000)),
      side(request("https://a.test/app.9c0d1e2f.js", 100_000), request("https://a.test/new.js", 1000)),
      null,
    );
    expect(resources.map((r) => [r.url, r.change])).toEqual([
      ["a.test/app.*.js", "changed"],
      ["a.test/old.js", "removed"],
      ["a.test/new.js", "added"],
    ]);
  });
});

describe("budgets", () => {
  const budget = (change: Partial<Budget>): Budget => ({
    id: "b",
    projectId: "p",
    name: "b",
    metric: "LCP",
    resourceType: null,
    urlContains: null,
    kind: "absolute",
    warn: 2000,
    fail: 3000,
    missing: "incomplete",
    ...change,
  });
  const outcome = (b: Partial<Budget>, list: Run[], base: Run[] = []) =>
    evaluateBudgets([budget(b)], list, base)[0]?.outcome;

  test("absolute limits in both directions", () => {
    expect(outcome({}, runs("LCP", [1000]))).toBe("pass");
    expect(outcome({}, runs("LCP", [2000]))).toBe("pass");
    expect(outcome({}, runs("LCP", [2500]))).toBe("warn");
    expect(outcome({}, runs("LCP", [3500]))).toBe("fail");
    const score = { metric: "lighthouse-performance", warn: 90, fail: 50 };
    expect(outcome(score, runs("lighthouse-performance", [95]))).toBe("pass");
    expect(outcome(score, runs("lighthouse-performance", [40]))).toBe("fail");
  });

  test("relative limits need a usable baseline", () => {
    const relative = { kind: "relative", warn: 0.05, fail: 0.1 } as const;
    expect(outcome(relative, runs("LCP", [1200]), runs("LCP", [1000]))).toBe("fail");
    expect(outcome(relative, runs("LCP", [500]), runs("LCP", [1000]))).toBe("pass");
    expect(outcome(relative, runs("LCP", [500]))).toBe("incomplete");
    expect(outcome(relative, runs("LCP", [500]), runs("LCP", [0]))).toBe("incomplete");
  });

  test("missing and partial data never pass", () => {
    expect(outcome({}, [run({})])).toBe("incomplete");
    expect(outcome({ missing: "fail" }, [run({})])).toBe("fail");
    expect(outcome({}, [run({ LCP: 1 }), run({})])).toBe("incomplete");
    expect(outcome({}, [run({ LCP: 1 }, { partial: true })])).toBe("incomplete");
  });

  test("resource scope", () => {
    const list = [run({}, { requests: [request("https://a.test/a.js", 10), request("https://b.test/b.js", 90)] })];
    const scoped = { metric: "resource-bytes", urlContains: "b.test", warn: 50, fail: 80 };
    expect(outcome(scoped, list)).toBe("fail");
    expect(outcome({ ...scoped, urlContains: "a.test" }, list)).toBe("pass");
    expect(outcome(scoped, [run({})])).toBe("incomplete");
  });
});
