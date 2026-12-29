import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import type { NetworkRequest, Session } from "@lagball/contracts";
import { describe, expect, test } from "vitest";
import { packArchive, unpackArchive } from "./archive.ts";
import { csvField } from "./csv.ts";
import { renderHar } from "./har.ts";
import { renderHtml } from "./html.ts";
import type { Report } from "./model.ts";

const at = "2026-01-01T00:00:00.000Z";
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const entry = (change: Record<string, unknown> = {}) => ({
  session: 0,
  file: "session.json",
  sha256: sha("{}"),
  text: "{}",
  ...change,
});
const archive = (entries: unknown[], change: Record<string, unknown> = {}) =>
  gzipSync(JSON.stringify({ format: "pulse-archive", version: 1, createdAt: at, entries, ...change }));

describe(".lagball archive", () => {
  test("round trip", async () => {
    const sessions = [{ "session.json": "{}", "network.json": "[1]" }, { "session.json": '{"b":1}' }];
    expect(await unpackArchive(await packArchive(sessions, at))).toEqual(sessions);
  });

  test.each([
    ["a path that leaves the folder", archive([entry({ file: "../../etc/passwd" })])],
    ["a file it does not know", archive([entry({ file: "heap-1.heapsnapshot" })])],
    ["duplicate files", archive([entry(), entry()])],
    ["a wrong checksum", archive([entry({ text: "{ }" })])],
    ["a gap in the sessions", archive([entry({ session: 1 })])],
    ["no sessions", archive([])],
    ["a session without a description", archive([entry({ file: "network.json" })])],
    ["extra fields", archive([entry({ link: "/etc/passwd" })])],
    ["too many entries", archive(Array.from({ length: 601 }, () => entry()))],
    ["another format", archive([entry()], { format: "zip" })],
    ["damaged data", archive([entry()]).subarray(0, 40)],
    ["something else", Buffer.from("PK\x03\x04")],
  ])("refuses %s", async (_name, data) => {
    await expect(unpackArchive(data)).rejects.toThrow("Cannot import this archive");
  });

  test("names the reason for a newer format and for a decompression bomb", async () => {
    await expect(unpackArchive(archive([], { version: 2 }))).rejects.toThrow("Update Lagball");
    await expect(unpackArchive(gzipSync(Buffer.alloc(301 * 2 ** 20)))).rejects.toThrow("expands to more than 300 MB");
  });
});

test("HTML report escapes values from the page and holds no script or external asset", () => {
  const hostile = `"><script>alert(1)</script><img src=x onerror=alert(1)>`;
  const session = {
    id: "1",
    createdAt: at,
    label: hostile,
    release: "",
    state: "completed",
    conditions: { url: hostile },
  };
  const report: Report = {
    format: "pulse-report",
    version: 1,
    generatedAt: at,
    project: hostile,
    sessions: [
      {
        session: session as unknown as Session,
        role: "candidate",
        metrics: [],
        partial: [hostile],
        annotations: [{ id: "a", sessionId: "1", startMs: 0, endMs: 1, text: hostile }],
      },
    ],
    comparison: null,
    budgets: [],
    findings: [],
    largestRequests: [{ url: hostile, type: "Script", status: 200, encodedBytes: null, decodedBytes: 1 }],
    limitations: [],
    retest: [],
  };
  const html = renderHtml(report);
  expect(html).not.toMatch(/<script|<img|<link|https?:\/\//i);
  expect(html.match(/&lt;script&gt;/g)?.length).toBeGreaterThanOrEqual(5);
  expect(html).toContain("default-src 'none'");
});

test("CSV defuses formulas and quotes separators", () => {
  expect(csvField("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
  expect(csvField('a,"b"')).toBe('"a,""b"""');
  expect(csvField(-1.5)).toBe("-1.5");
});

test("HAR leaves out requests without real timings", () => {
  const complete = {
    url: "https://a.test/?q=1",
    method: "GET",
    status: 200,
    startMs: 5,
    phases: { queued: null, dns: 1, connect: 2, tls: 3, send: 1, wait: 4, receive: 5 },
    requestHeaders: {},
    responseHeaders: { "cache-control": "no-store" },
    encodedBytes: 10,
    decodedBytes: 20,
  };
  const requests = [complete, { ...complete, phases: null }] as unknown as NetworkRequest[];
  const { json, omitted } = renderHar({
    requests,
    startedAt: at,
    pageUrl: "p",
    browser: { product: "C", version: "1" },
  });
  const { log } = JSON.parse(json);
  expect(omitted).toBe(1);
  expect(log.entries).toHaveLength(1);
  expect(log.entries[0]).toMatchObject({
    startedDateTime: "2026-01-01T00:00:00.005Z",
    time: 16,
    timings: { blocked: -1, connect: 5, ssl: 3 },
  });
});
