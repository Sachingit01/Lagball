import { emptyTelemetry, type NetworkRequest } from "@lagball/contracts";
import { expect, test } from "vitest";
import { findFindings } from "./findings.ts";

const request = (over: Partial<NetworkRequest>): NetworkRequest =>
  ({
    id: "1:0",
    url: "https://x.test/a.js",
    type: "Script",
    status: 200,
    state: "finished",
    cache: null,
    mimeType: "text/javascript",
    decodedBytes: 100,
    responseHeaders: { "cache-control": "max-age=1" },
    startMs: 0,
    errorText: null,
    ...over,
  }) as NetworkRequest;

const vital = (name: "LCP" | "INP", value: number) => ({
  name,
  value,
  rating: "good" as const,
  t: 0,
  quality: "provisional" as const,
  attribution: {},
});

test("clean evidence yields no findings", () => {
  expect(
    findFindings({
      telemetry: { ...emptyTelemetry(), vitals: [vital("LCP", 2500)] },
      requests: [request({})],
      audit: null,
    }),
  ).toEqual([]);
});

test("rules fire past their thresholds and order by severity", () => {
  const telemetry = {
    ...emptyTelemetry(),
    vitals: [vital("LCP", 4500)],
    marks: [{ t: 0, kind: "longtask" as const, durationUs: 120_000 }],
  };
  const requests = [request({ decodedBytes: 600_000, responseHeaders: {} }), request({ id: "2:0", status: 404 })];
  const found = findFindings({ telemetry, requests, audit: null });
  expect(found.map((f) => f.ruleId)).toEqual([
    "vital-lcp",
    "failed-requests",
    "large-resources",
    "long-tasks",
    "uncompressed-text",
    "no-cache-policy",
  ]);
  expect(found.every((f) => f.evidence.length > 0)).toBe(true);
});
