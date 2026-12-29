// Journeys, experiments, comparison, budgets and exports against real Chrome.
import { randomUUIDv7 } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { CommandInput, Step } from "@lagball/contracts";
import { afterAll, beforeAll, expect, test } from "vitest";
import { FIXTURE_PASSWORD } from "../fixtures/lab.ts";
import { labEngine } from "./lab-engine.ts";

let t: Awaited<ReturnType<typeof labEngine>>;
beforeAll(async () => {
  t = await labEngine();
});
afterAll(() => t.close());

type StepDraft = { action: Step["action"]; [key: string]: unknown };
type Definition = CommandInput<"scenarios.create">["definition"];
const role = (value: string, name: string) => ({ locators: [{ by: "role", value, name }] });
const scenario = async (name: string, steps: StepDraft[]) =>
  t.call("scenarios.create", {
    projectId: t.projectId,
    definition: {
      formatVersion: 1,
      name,
      steps: steps.map((s) => ({ id: randomUUIDv7(), timeoutMs: 3000, ...s })),
    } as Definition,
  });
const play = async (scenarioId: string, change = {}) => {
  const { id } = await t.call("sessions.start", {
    ...t.at("/"),
    label: "",
    config: t.config({ maxDurationSec: 30, ...change }),
    scenarioId,
  });
  const session = await t.settled(id);
  return { session, result: await t.call("scenarios.result", { sessionId: id }) };
};

const LOGIN: StepDraft[] = [
  { action: "navigate", path: "/login" },
  { action: "fill", locators: [{ by: "label", value: "User name" }], value: "fixture-user" },
  { action: "fill", locators: [{ by: "css", value: "input[type=password]" }], secret: "FIXTURE_PASSWORD" },
  { action: "click", ...role("button", "Sign in") },
  { action: "assert-url", contains: "/dashboard" },
  { action: "start-measure", name: "load report" },
  {
    action: "click",
    locators: [
      { by: "testid", value: "renamed" },
      { by: "css", value: "#load" },
    ],
  },
  { action: "wait-response", urlContains: "/api/report" },
  { action: "assert-text", locators: [{ by: "testid", value: "report" }], text: "Report ready" },
  { action: "stop-measure", name: "load report" },
];

test("login journey: runs, measures, warns about a stale locator and never stores the password", async () => {
  const { id } = await scenario("login", LOGIN);
  await expect(play(id)).rejects.toThrow("Set these secrets first: FIXTURE_PASSWORD");
  await t.call("secrets.set", { name: "FIXTURE_PASSWORD", value: FIXTURE_PASSWORD });

  const { session, result } = await play(id, { mode: "trace" });
  expect(result?.steps.filter((s) => s.status !== "passed")).toEqual([]);
  expect(session.state).toBe("completed");
  expect(result?.steps[6]?.warning).toContain("matched 0 elements");
  const [measure] = result?.measures ?? [];
  expect(measure?.endMs).toBeGreaterThan((measure?.startMs ?? 0) + 130); // 80 ms of work and a 60 ms response
  expect(measure?.longTasks).toBeGreaterThanOrEqual(1);
  expect((await t.call("metrics.list", { projectId: t.projectId })).map((m) => m.name)).toContain(
    "measure:load report",
  );

  // The page put the password into a URL and the console. No file, database or event may hold it.
  const spellings = [
    FIXTURE_PASSWORD,
    encodeURIComponent(FIXTURE_PASSWORD),
    JSON.stringify(FIXTURE_PASSWORD).slice(1, -1),
  ];
  const files = readdirSync(t.dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  expect(files.length).toBeGreaterThan(4);
  for (const file of files) {
    const text = readFileSync(join(file.parentPath, file.name)).toString("utf8");
    for (const spelling of spellings) expect(text.includes(spelling), `${file.name} holds the password`).toBe(false);
  }
  const telemetry = await t.call("telemetry.get", { sessionId: session.id });
  expect(telemetry?.console.some((c) => c.text.includes("[secret FIXTURE_PASSWORD]"))).toBe(true);
  expect(await t.call("secrets.names", {})).toEqual(["FIXTURE_PASSWORD"]);
});

test("frames, popups and failures", async () => {
  const frames = await scenario("frames", [
    { action: "navigate", path: "/dashboard" },
    { action: "click", ...role("button", "Confirm"), frame: "#frame" },
    { action: "assert-visible", ...role("button", "Confirmed"), frame: "#frame" },
    { action: "click", ...role("link", "Open details") },
    { action: "switch-page", to: "latest" },
    { action: "assert-url", contains: "/popup" },
    { action: "switch-page", to: "first" },
    { action: "assert-url", contains: "/dashboard" },
  ]);
  const passed = await play(frames.id);
  expect(passed.result?.steps.map((s) => s.error ?? s.status)).toEqual(Array(8).fill("passed"));

  const broken = await scenario("broken", [
    { action: "navigate", path: "/dashboard" },
    { action: "click", ...role("button", "Gone"), timeoutMs: 500 },
    { action: "click", ...role("button", "Load report") },
  ]);
  const failed = await play(broken.id);
  expect(failed.session.state).toBe("failed");
  expect(failed.result?.steps.map((s) => s.status)).toEqual(["passed", "failed", "skipped"]);
  expect(failed.result?.steps[1]?.error).toBe('role "button" named "Gone" matched 0 elements');
  const { manifest } = await t.call("sessions.get", { id: failed.session.id });
  expect(manifest?.partial.join()).toContain("Step 2 (click) failed");

  const late = await scenario("late", [
    { action: "navigate", path: "/dashboard" },
    { action: "assert-text", locators: [{ by: "testid", value: "report" }], text: "never", timeoutMs: 60_000 },
  ]);
  const cut = await play(late.id, { maxDurationSec: 3 });
  expect(cut.session.state).toBe("failed");
  expect((await t.call("sessions.get", { id: cut.session.id })).manifest?.partial.join()).toContain("did not finish");

  const away = await scenario("away", [{ action: "navigate", path: "https://example.com/" }]);
  await expect(play(away.id)).rejects.toThrow("must stay on the environment's origin");
});

test("experiment: blocking the vendor script, alternating runs, the page still works", async () => {
  const { id: scenarioId } = await scenario("dashboard", [
    { action: "navigate", path: "/dashboard" },
    { action: "click", ...role("button", "Load report") },
    { action: "assert-text", locators: [{ by: "testid", value: "report" }], text: "Report ready" },
  ]);
  const base = { ...t.at("/"), name: "Block vendor", config: t.config({ maxDurationSec: 30 }), scenarioId, count: 3 };
  await expect(
    t.call("runs.start", { ...base, candidate: { ...base.config, cache: "warm", network: "slow4g" } }),
  ).rejects.toThrow("Change one setting at a time");

  const group = await t.call("runs.start", {
    ...base,
    candidate: { ...base.config, blockUrls: [t.lab.vendorPattern] },
  });
  expect(group.variable).toBe("blockUrls");
  await expect(t.call("sessions.start", { ...t.at("/"), label: "", config: base.config })).rejects.toThrow("run group");
  const runs = await t.group(group.id, 6);
  expect(runs.map((r) => r.variant?.[0]).join("")).toBe("bccbbc");
  expect(runs.every((r) => r.state === "completed")).toBe(true);

  const side = (variant: string) => runs.filter((r) => r.variant === variant).map((r) => r.id);
  const result = await t.call("comparisons.create", { baselineIds: side("baseline"), candidateIds: side("candidate") });
  expect(result).toMatchObject({ comparable: true, intended: "blockUrls", mismatches: [] });
  const metric = (name: string) => result.metrics.find((m) => m.name === name);
  expect(metric("long-task-excess")?.verdict).toBe("improved");
  // Blocking shows up as a failed request, so the trade-off is visible.
  expect(metric("failed-requests")?.absolute).toBe(1);
});

test("slow and improved versions: verdicts, budgets, report, exports and import", async () => {
  const repeat = async (path: string, name: string) => {
    const config = t.config({ maxDurationSec: 3 });
    const { id } = await t.call("runs.start", { ...t.at(path), name, config, count: 3 });
    return (await t.group(id, 3)).map((s) => s.id);
  };
  const baselineIds = await repeat("/shop?v=slow", "slow");
  const sessionIds = await repeat("/shop?v=improved", "improved");

  // Different URLs are different conditions, so nothing is judged automatically.
  const result = await t.call("comparisons.create", { baselineIds, candidateIds: sessionIds });
  expect(result.mismatches.map((m) => m.key)).toEqual(["url"]);
  const lcp = result.metrics.find((m) => m.name === "LCP");
  expect(lcp?.absolute).toBeLessThan(-400);
  expect(lcp?.verdict).toBe("inconclusive");
  expect(result.resources.map((r) => [r.url.split("/").at(-1), r.change])).toEqual(
    expect.arrayContaining([
      ["shop.*.js", "changed"],
      ["legacy-widget.js", "removed"],
    ]),
  );

  const budget = { resourceType: null, urlContains: null, kind: "absolute", missing: "incomplete" } as const;
  for (const fields of [
    { name: "Script", metric: "script-bytes", warn: 50_000, fail: 100_000 },
    { name: "Interaction", metric: "INP", warn: 200, fail: 500 },
  ]) {
    await t.call("budgets.create", { projectId: t.projectId, budget: { ...budget, ...fields } });
  }
  const outcomes = async (ids: string[]) =>
    (await t.call("budgets.evaluate", { sessionIds: ids, baselineIds: [] })).map((r) => r.outcome);
  expect(await outcomes(baselineIds)).toEqual(["fail", "incomplete"]);
  expect(await outcomes(sessionIds)).toEqual(["pass", "incomplete"]);

  const text = async (format: "html" | "json" | "csv" | "pdf") => {
    const file = await t.call("exports.create", { sessionIds, baselineIds, format, raw: [] });
    return Buffer.from(file.base64, "base64").toString("latin1");
  };
  expect(await text("html")).toContain("shop.*.js");
  expect(JSON.parse(await text("json")).comparison.metrics.length).toBeGreaterThan(5);
  expect((await text("csv")).split("\r\n").length).toBeGreaterThan(20);
  expect((await text("pdf")).startsWith("%PDF-")).toBe(true);
  const har = await t.call("exports.create", {
    sessionIds: [sessionIds[0] ?? ""],
    baselineIds: [],
    format: "har",
    raw: [],
  });
  const { log } = JSON.parse(Buffer.from(har.base64, "base64").toString("utf8"));
  expect(log.entries.length).toBeGreaterThanOrEqual(3);

  const packed = await t.call("exports.create", { sessionIds, baselineIds: [], format: "lagball", raw: [] });
  const content = JSON.parse(gunzipSync(Buffer.from(packed.base64, "base64")).toString("utf8"));
  const names = new Set(content.entries.map((e: { file: string }) => e.file));
  expect([...names].sort()).toEqual([
    "annotations.json",
    "manifest.json",
    "metrics.json",
    "network.json",
    "resources.json",
    "session.json",
    "telemetry.json",
  ]);
  const target = await t.call("projects.create", { name: "Import", description: "" });
  const imported = await t.call("archives.import", { projectId: target.id, base64: packed.base64 });
  expect(imported).toHaveLength(3);
  const back = await t.call("metrics.list", { projectId: target.id });
  const original = (await t.call("metrics.list", { projectId: t.projectId })).filter((m) =>
    sessionIds.includes(m.sessionId),
  );
  const values = (list: typeof back) => list.map((m) => `${m.name} ${m.value}`).sort();
  expect(values(back)).toEqual(values(original));

  // An archive that fails half way through leaves nothing behind.
  content.entries.find((e: { file: string }) => e.file === "network.json").text = "[]";
  const { gzipSync } = await import("node:zlib");
  const damaged = gzipSync(JSON.stringify(content)).toString("base64");
  await expect(t.call("archives.import", { projectId: target.id, base64: damaged })).rejects.toThrow("checksum");
  expect(await t.call("sessions.list", { projectId: target.id })).toHaveLength(3);
});

test("storage: pinned sessions survive pruning, and the backup opens", async () => {
  const [newest] = await t.call("sessions.list", { projectId: t.projectId });
  await t.call("sessions.update", { id: newest?.id ?? "", pinned: true, release: "v1" });
  const prune = { projectId: t.projectId, olderThanDays: 0 };
  const preview = await t.call("storage.prune", { ...prune, dryRun: true });
  expect(preview.sessions).toBeGreaterThan(5);
  const backup = await t.call("storage.backup", {});
  expect(await t.call("storage.prune", { ...prune, dryRun: false })).toEqual(preview);
  expect(await t.call("sessions.list", { projectId: t.projectId })).toMatchObject([{ pinned: true, release: "v1" }]);
  expect((await t.call("storage.usage", {})).projects).toHaveLength(2);

  const { openDatabase, sessionRepository } = await import("@lagball/storage");
  const copy = openDatabase(backup.path);
  expect(sessionRepository(copy).list(t.projectId).length).toBe(preview.sessions + 1);
  copy.sqlite.close();
});
