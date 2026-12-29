import type { NetworkRequest } from "@lagball/contracts";
import { expect, test } from "vitest";
import { buildIssues, pageContext, promptOf } from "./issues.ts";

const failed = {
  id: "1:0",
  url: "https://x.test/a.js?token=abc123secret",
  method: "GET",
  type: "Script",
  status: 500,
  state: "finished",
  cache: null,
  encodedBytes: null,
  decodedBytes: null,
  responseHeaders: {},
  initiator: { type: "parser", url: null, line: null },
  startMs: 0,
  endMs: 10,
  errorText: null,
} as unknown as NetworkRequest;
const evidence = { telemetry: null, requests: [failed], audit: null };

test("a prompt states the problem and the page without leaking query secrets", () => {
  const issues = buildIssues(evidence);
  expect(issues.map((i) => i.ruleId)).toContain("failed-requests");
  const prompt = promptOf(pageContext("https://x.test/?token=abc123secret", [], evidence), issues);
  expect(prompt).toContain("found by Lagball");
  expect(prompt).toContain("https://x.test/a.js");
  expect(prompt).not.toContain("abc123secret");
});

test("no evidence gives no issues", () => {
  expect(buildIssues({ ...evidence, requests: [] })).toEqual([]);
});
