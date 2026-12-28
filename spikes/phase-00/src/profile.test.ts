import assert from "node:assert/strict";
import { test } from "node:test";
import { selfTimeByFunction } from "./profile.ts";

const frame = (functionName: string) => ({ functionName, scriptId: "1", url: "", lineNumber: 0, columnNumber: 0 });
const nodes = [
  { id: 1, callFrame: frame("a") },
  { id: 2, callFrame: frame("b") },
];

test("weights each sample until the next one, including out-of-order deltas", () => {
  // absolute sample times: a@110, b@140, a@130
  const totals = selfTimeByFunction({ nodes, startTime: 100, endTime: 160, samples: [1, 2, 1], timeDeltas: [10, 30, -10] });
  assert.deepEqual(Object.fromEntries(totals), { a: 30, b: 20 });
});

test("rejects malformed profiles", () => {
  assert.throws(() => selfTimeByFunction({ nodes, startTime: 0, endTime: 1, samples: [1], timeDeltas: [] }));
  assert.throws(() => selfTimeByFunction({ nodes, startTime: 0, endTime: 1, samples: [9], timeDeltas: [0] }));
});
