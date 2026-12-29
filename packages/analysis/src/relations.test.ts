import { emptyTelemetry, type NetworkRequest } from "@lagball/contracts";
import { expect, test } from "vitest";
import { relationsForRange, relationsForRequest } from "./relations.ts";

const request = (id: string, url: string, startMs: number, endMs: number | null, from: string | null) =>
  ({ id, url, startMs, endMs, initiator: { type: "script", url: from, line: 0 } }) as NetworkRequest;
const a = request("a", "https://x.test/app.js", 0, 10, null);
const b = request("b", "https://x.test/data", 20, null, a.url);

test("initiator links are observed and LCP attribution is labelled", () => {
  const telemetry = {
    ...emptyTelemetry(),
    vitals: [
      {
        name: "LCP" as const,
        value: 1,
        rating: "good" as const,
        t: 0,
        quality: "provisional" as const,
        attribution: { url: a.url },
      },
    ],
  };
  expect(relationsForRequest(a, [a, b], telemetry).map((r) => r.type)).toEqual(["initiator", "attributed-to"]);
});

test("time overlap is never presented as cause", () => {
  const found = relationsForRange([15, 30], [a, b], null, null);
  expect(found.map((r) => [r.requestId, r.confidence])).toEqual([["b", "temporal only"]]);
});
