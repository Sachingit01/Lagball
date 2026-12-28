import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeEvents } from "@paulirish/trace_engine/analyze-trace.mjs";
import { chromium } from "playwright";
import { runAudit } from "./audit.ts";
import { environment } from "./env.ts";
import { BLOCKING_FN, CLICK_TASK_MS, LONG_TASK_MS, startFixture } from "./fixture.ts";
import { assertSafeLaunch, descendants, launchSafety, survivors } from "./procs.ts";
import { selfTimeByFunction } from "./profile.ts";
import { recordPage } from "./record.ts";
import { reloadSession, saveSession } from "./store.ts";

const headless = !process.argv.includes("--headed");
const dir = join(import.meta.dirname, "..", "artifacts", `${new Date().toISOString().replaceAll(":", "-")}-${headless ? "headless" : "headed"}`);
mkdirSync(dir, { recursive: true });

const fixture = await startFixture();
try {
  const browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true, headless });
  const procs = descendants();
  let traced, profiled, safety, browserVersion;
  try {
    safety = launchSafety(procs);
    assertSafeLaunch(safety);
    browserVersion = browser.version();
    traced = await recordPage(browser, fixture.url, "trace");
    profiled = await recordPage(browser, fixture.url, "cpu");
  } finally {
    await browser.close();
  }
  const leftover = await survivors(procs);
  const audit = await runAudit(fixture.url);

  assert(traced.trace && profiled.cpuProfile);
  const traceEvents: { name: string; dur?: number }[] = JSON.parse(traced.trace.data.toString("utf8")).traceEvents;
  const { parsedTrace } = await analyzeEvents(traceEvents); // the DevTools trace engine validates the format
  const selfTime = selfTimeByFunction(profiled.cpuProfile);
  const lhr = JSON.parse(audit.report);
  const count = (kind: string) => traced.network.filter((e) => e.kind === kind).length;

  const summary = {
    environment: environment(browserVersion, headless),
    safety: { capture: safety, audit: audit.safety },
    leftoverProcesses: [...leftover, ...audit.leftover],
    network: { request: count("request"), redirect: count("redirect"), response: count("response"), finished: count("finished"), failed: count("failed") },
    vitals: Object.fromEntries(Object.entries(traced.probe.vitals).map(([name, v]) => [name, { value: v.value, status: "provisional" }])),
    missingVitals: ["TTFB", "FCP", "LCP", "CLS", "INP"].filter((n) => !(n in traced.probe.vitals)),
    vitalsBeforeInteraction: traced.vitalsBeforeInteraction,
    unsupportedObservers: traced.probe.unsupported,
    longTasksMs: traced.probe.entries.filter((e) => e.type === "longtask").map((e) => e.duration),
    trace: {
      events: traceEvents.length,
      bytes: traced.trace.data.length,
      dataLoss: traced.trace.dataLossOccurred,
      parsedBy: "@paulirish/trace_engine",
      parsedKeys: Object.keys(parsedTrace).length,
      longestRunTaskMs: traceEvents.filter((e) => e.name === "RunTask").reduce((max, e) => Math.max(max, e.dur ?? 0), 0) / 1000,
    },
    cpu: { samples: profiled.cpuProfile.samples?.length ?? 0, blockingFunctionSelfMs: (selfTime.get(BLOCKING_FN) ?? 0) / 1000, performanceNowSelfMs: (selfTime.get("now") ?? 0) / 1000, injectedBlockingMs: LONG_TASK_MS + CLICK_TASK_MS },
    lighthouse: {
      version: lhr.lighthouseVersion,
      runtimeError: lhr.runtimeError ?? null,
      warnings: lhr.runWarnings,
      throttlingMethod: lhr.configSettings.throttlingMethod,
      formFactor: lhr.configSettings.formFactor,
      scores: Object.fromEntries(Object.entries<{ score: number | null }>(lhr.categories).map(([k, v]) => [k, v.score])),
    },
    clocks: traced.clocks,
  };

  // Written before the checks so a failing run keeps its evidence.
  writeFileSync(join(dir, "summary.json"), JSON.stringify(summary, null, 2));
  assert.deepEqual(summary.leftoverProcesses, [], "browser processes survived close");
  assert(summary.network.request > 0 && summary.network.failed > 0 && summary.network.redirect > 0, "expected network events");
  assert(!summary.vitalsBeforeInteraction.includes("INP") && summary.missingVitals.length === 0, "unexpected vitals state");
  assert(summary.trace.events > 0 && !summary.trace.dataLoss, "trace empty or lossy");
  assert(summary.cpu.blockingFunctionSelfMs > 0, "blocking function not sampled");
  assert.equal(summary.lighthouse.runtimeError, null);

  const id = saveSession(dir, summary, [
    { name: "network.ndjson", data: traced.network.map((e) => JSON.stringify(e)).join("\n") },
    { name: "page-probe.json", data: JSON.stringify(traced.probe) },
    { name: "trace.json", data: traced.trace.data },
    { name: "profile.cpuprofile", data: JSON.stringify(profiled.cpuProfile) },
    { name: "lighthouse.json", data: audit.report },
  ]);
  const reloaded = reloadSession(dir, id);
  writeFileSync(join(dir, "summary.json"), JSON.stringify({ sessionId: id, ...summary }, null, 2));
  console.log(JSON.stringify({ sessionId: id, dir, ...summary, clocks: { ...summary.clocks, cdpMetrics: undefined }, reloaded: { artifacts: reloaded.artifacts, sqlite: reloaded.sqliteVersion } }, null, 2));
} finally {
  await fixture.close();
}
