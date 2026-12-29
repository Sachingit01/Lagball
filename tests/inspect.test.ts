// Rendering, memory, coverage and resource labs against real Chrome and pages with known defects.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { COVERAGE_CSS, COVERAGE_JS } from "../fixtures/lab.ts";
import { hasRequests, labEngine } from "./lab-engine.ts";
import { descendants } from "./platform.ts";

let t: Awaited<ReturnType<typeof labEngine>>;
beforeAll(async () => {
  t = await labEngine();
});
afterAll(() => t.close());

test("rendering mode shows jank, dropped frames and layout shifts with their boxes", async () => {
  const session = await t.record("/jank", { mode: "rendering", device: "mobile", screenshots: true });
  expect(session.state).toBe("completed");
  const view = await t.call("rendering.get", { sessionId: session.id, slowFactor: 2 });
  if (!view) throw new Error("no rendering view");
  expect(view.refreshMs).toBeGreaterThan(5);
  expect(view.drawn).toBeGreaterThan(30);
  expect(view.slow.some((f) => f.durationMs >= 70)).toBe(true);
  expect(view.work.map((w) => w.category)).toContain("layout");

  const shift = view.shifts.find((s) => s.moved?.some((m) => m.node === "p#victim"));
  const victim = shift?.moved?.find((m) => m.node === "p#victim");
  // Rects of layout-shift entries are in CSS pixels, also at a device pixel ratio of 2.625.
  expect((victim?.after[1] ?? 0) - (victim?.before[1] ?? 0)).toBeCloseTo(120, 0);
  expect(shift?.viewport).toMatchObject({ width: 412, height: 915, dpr: 2.625 });
  expect(view.cls).toBeGreaterThan(0);

  const images = await t.call("screenshots.list", { sessionId: session.id });
  expect(images?.length).toBeGreaterThan(1);
  expect(images?.[0]).toMatchObject({ width: 412, height: 915 });
  expect(images?.some((i) => i.atMs < (shift?.t ?? 0) / 1000)).toBe(true);
  expect(images?.some((i) => i.atMs > (shift?.t ?? 0) / 1000)).toBe(true);
});

test("without the opt-in there is no screenshot, and other modes claim no frame data", async () => {
  const session = await t.record("/jank", { mode: "trace", maxDurationSec: 3 });
  expect(await t.call("screenshots.list", { sessionId: session.id })).toBeNull();
  expect(await t.call("rendering.get", { sessionId: session.id, slowFactor: 2 })).toBeNull();
});

test("coverage: executed branches, CSS rules, sources and page resources", async () => {
  const session = await t.record("/coverage", { mode: "coverage", captureSource: true, maxDurationSec: 3 });
  expect(session.state).toBe("completed");
  const view = await t.call("coverage.get", { sessionId: session.id });
  const js = view?.entries.find((e) => e.url.endsWith("/coverage.js"));
  const css = view?.entries.find((e) => e.url.endsWith("/coverage.css"));
  if (!js || !css) throw new Error("entries missing");
  expect(js.units).toBe(COVERAGE_JS.length);
  expect(js.utf8Bytes).toBe(Buffer.byteLength(COVERAGE_JS));
  expect(js.utf8Bytes).toBeGreaterThan(js.units);
  const ran = (text: string, ranges: number[][], part: string) => {
    const at = text.indexOf(part);
    return ranges.some(([from = 0, to = 0]) => from <= at && at + part.length <= to);
  };
  expect(ran(COVERAGE_JS, js.used, "return label.length")).toBe(true);
  expect(ran(COVERAGE_JS, js.used, "this branch never runs")).toBe(false);
  expect(ran(COVERAGE_JS, js.used, "never called")).toBe(false);
  expect(ran(COVERAGE_CSS, css.used, "color: #123456")).toBe(true);
  expect(ran(COVERAGE_CSS, css.used, "color: red")).toBe(false);
  expect((await t.call("coverage.source", { sessionId: session.id, id: js.id })).text).toBe(COVERAGE_JS);

  const map = JSON.stringify({ version: 3, sources: ["../src/fixture.ts"], mappings: "AAAA" });
  const mapped = await t.call("coverage.importMap", { sessionId: session.id, id: js.id, map });
  expect(mapped.entries.find((e) => e.id === js.id)?.originals).toEqual([
    { source: "../src/fixture.ts", units: js.units, usedUnits: js.usedUnits },
  ]);

  const { page, parties } = await t.call("resources.get", { sessionId: session.id });
  expect(page?.dom.maxDepth).toBeGreaterThanOrEqual(8);
  expect(page?.images.find((i) => i.responsive)).toMatchObject({ naturalWidth: 1200, width: 150 });
  expect(page?.fonts[0]).toMatchObject({ family: "Fixture", display: "swap", status: "error" });
  expect(parties).toMatchObject([{ firstParty: true, cpuSelfMs: null }]);
});

test("source text is not kept without consent", async () => {
  const session = await t.record("/coverage", { mode: "coverage", maxDurationSec: 3 });
  const entry = (await t.call("coverage.get", { sessionId: session.id }))?.entries[0];
  await expect(t.call("coverage.source", { sessionId: session.id, id: entry?.id ?? "" })).rejects.toThrow(
    "not captured",
  );
});

/** Three snapshots with 5 openings between them. */
async function study(path: string) {
  const step = (action: string, rest = {}) => ({ id: crypto.randomUUID(), action, ...rest });
  const button = { locators: [{ by: "role", value: "button", name: "Open and close panel" }] };
  const definition = {
    formatVersion: 1,
    name: `memory ${path}`,
    steps: [
      step("navigate", { path }),
      step("click", button),
      step("heap-snapshot", { name: "before", forceGc: true }),
      ...Array.from({ length: 5 }, () => step("click", button)),
      step("heap-snapshot", { name: "middle", forceGc: true }),
      ...Array.from({ length: 5 }, () => step("click", button)),
      step("heap-snapshot", { name: "after", forceGc: true }),
    ],
  } as unknown as Parameters<typeof t.call<"scenarios.create">>[1]["definition"];
  const scenario = await t.call("scenarios.create", { projectId: t.projectId, definition });
  const started = await t.call("sessions.start", {
    ...t.at(path),
    label: "",
    config: t.config({ mode: "memory", maxDurationSec: 60 }),
    scenarioId: scenario.id,
  });
  expect((await t.settled(started.id)).state).toBe("completed");
  const files = await t.call("heap.list", { sessionId: started.id });
  const [before, after] = [files[0], files.at(-1)];
  if (!before || !after) throw new Error("snapshots missing");
  const diff = await t.call("heap.compare", { sessionId: started.id, before: before.name, after: after.name });
  const panels = diff.groups.find((g) => g.constructorName === "FixturePanel");
  return { sessionId: started.id, after: after.name, added: panels?.countDelta ?? 0 };
}

test("memory: the leaking page keeps panels, the stable page does not", async () => {
  const leaking = await study("/leak");
  const stable = await study("/stable");
  expect(leaking.added).toBe(10);
  expect(stable.added).toBeLessThanOrEqual(0);
  const suspect = async (sessionId: string) =>
    (await t.call("heap.suspects", { sessionId })).find((s) => s.constructorName === "FixturePanel");
  expect((await suspect(leaking.sessionId))?.counts).toEqual([1, 6, 11]); // the first is the prototype
  expect(await suspect(stable.sessionId)).toBeUndefined();

  const at = { sessionId: leaking.sessionId, name: leaking.after };
  const heap = await t.call("heap.analyze", at);
  expect(heap.detached.some((o) => o.name.includes("HTMLDivElement") || o.name.startsWith("<div"))).toBe(true);
  const [panel] = await t.call("heap.objects", { ...at, constructorName: "FixturePanel" });
  // 5000 doubles of 8 bytes are only reachable through the panel.
  expect(panel?.retainedBytes).toBeGreaterThan(40_000);
  expect(panel?.shallowBytes).toBeLessThan(200);
  const path = await t.call("heap.path", { ...at, objectId: panel?.id ?? 0 });
  expect(path.at(-1)?.object.name).toBe("FixturePanel");
  expect(path.map((p) => p.via)).toContain("kept");
  expect(await t.call("heap.allocations", { sessionId: leaking.sessionId })).not.toBeNull();
});

test("a snapshot cut off by cancelling leaves nothing behind, and other modes refuse snapshots", async () => {
  const { id } = await t.call("sessions.start", {
    ...t.at("/leak"),
    label: "",
    config: t.config({ mode: "memory", maxDurationSec: 60 }),
  });
  await t.wait(async () => (await t.call("sessions.get", { id })).session.state === "recording");
  await sleep(500);
  const snapshot = t.call("heap.capture", { sessionId: id, forceGc: false }).catch(() => null);
  await t.call("sessions.cancel", { id });
  await snapshot;
  expect((await t.settled(id)).state).toBe("cancelled");
  expect(await t.call("heap.list", { sessionId: id })).toEqual([]);
  expect(() => readFileSync(join(t.dir, "artifacts", id, "manifest.json"))).toThrow("ENOENT");

  const light = await t.call("sessions.start", { ...t.at("/stable"), label: "", config: t.config() });
  await t.wait(async () => (await t.call("sessions.get", { id: light.id })).session.state === "recording");
  await expect(t.call("heap.capture", { sessionId: light.id, forceGc: false })).rejects.toThrow("memory mode");
  await t.settled(light.id);
});

test("when files cannot be written, the session ends as failed and the next one works", async () => {
  const { id } = await t.call("sessions.start", { ...t.at("/stable"), label: "", config: t.config() });
  await t.wait(async () => (await t.call("sessions.get", { id })).session.state === "recording");
  // Stands in for a full disk on every system: a folder is in the way of the file to be written.
  const folder = join(t.dir, "artifacts", id);
  await t.wait(async () => existsSync(join(folder, "manifest.json")));
  mkdirSync(join(folder, "manifest.json.tmp"));
  expect((await t.settled(id)).state).toBe("failed");
  expect((await t.record("/stable")).state).toBe("completed");
});

test.each(["while loading", "after loading"])(
  "a page that crashes %s ends the recording with its reason",
  async (when) => {
    // Long enough to list the processes, which takes seconds on Windows.
    const { id } = await t.call("sessions.start", {
      ...t.at("/stable"),
      label: "",
      config: t.config({ maxDurationSec: 60 }),
    });
    await t.wait(async () => (await t.call("sessions.get", { id })).session.state === "recording");
    if (when === "after loading") await t.wait(async () => hasRequests(t.events, id));
    const renderers = descendants("--type=renderer");
    expect(renderers.length).toBeGreaterThan(0);
    for (const pid of renderers) process.kill(pid, "SIGKILL");
    await t.settled(id);
    const { manifest } = await t.call("sessions.get", { id });
    // The notes are part of the check, so a failure says what was seen instead.
    expect([manifest?.stopReason, manifest?.partial]).toEqual(["crash", [expect.stringContaining("crash")]]);
    if (when === "after loading") expect(await t.call("network.list", { sessionId: id })).not.toEqual([]);
    expect(descendants("--type=renderer")).toEqual([]);
  },
);

test("a missing browser fails the session with a message, and the engine stays usable", async () => {
  const launch = vi
    .spyOn(chromium, "launch")
    .mockRejectedValue(new Error("Chromium distribution 'chrome' is not found at /opt/google/chrome/chrome"));
  try {
    const { id } = await t.call("sessions.start", { ...t.at("/stable"), label: "", config: t.config() });
    expect((await t.settled(id)).state).toBe("failed");
    const { manifest } = await t.call("sessions.get", { id });
    expect(manifest?.partial.join()).toContain("Could not launch Chrome");
  } finally {
    launch.mockRestore();
  }
  expect((await t.record("/stable")).state).toBe("completed");
});

test("an audit uses the requested throttling and keeps what each audit could save", async () => {
  const custom = { latencyMs: 300, downloadKbps: 2000, uploadKbps: 1000, cpuSlowdown: 2 };
  const { id } = await t.call("audits.run", {
    ...t.at("/shop"),
    formFactor: "desktop",
    throttling: { method: "devtools", custom },
  });
  expect((await t.settled(id)).state).toBe("completed");
  const audit = await t.call("audits.get", { sessionId: id });
  const raw = JSON.parse((await t.call("audits.raw", { sessionId: id })).json);
  expect(raw.configSettings.throttlingMethod).toBe("devtools");
  expect(raw.configSettings.throttling).toMatchObject({ requestLatencyMs: 300, cpuSlowdownMultiplier: 2 });
  expect(audit?.throttlingValues).toBe("300 ms, 2000/1000 kbps, CPU 2x slower");
  const minify = audit?.audits.find((a) => a.id === "unminified-javascript")?.opportunity;
  expect(minify?.savingsBytes).toBe(raw.audits["unminified-javascript"].details.overallSavingsBytes);
  expect(minify?.items[0]?.what).toContain("/shop.aaaa1111.js");
  expect(minify?.items[0]?.wastedBytes).toBeGreaterThan(300_000);
  const { conditions } = (await t.call("sessions.get", { id })).session;
  expect(conditions?.network).toBe("devtools throttling (300 ms, 2000/1000 kbps, CPU 2x slower)");
});
