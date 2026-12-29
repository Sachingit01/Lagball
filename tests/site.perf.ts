// Records a real site you are authorized to test: LAGBALL_SITE_URL=https://... pnpm bench tests/site.perf.ts
import { randomUUIDv7 } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import pino from "pino";
import { chromium } from "playwright";
import { expect, test } from "vitest";
import {
  type CommandInput,
  type CommandName,
  type CommandOutput,
  DEFAULT_CAPTURE,
} from "../packages/contracts/src/index.ts";
import { createEngine } from "../packages/engine/src/engine.ts";
import { REMOVE } from "./platform.ts";

const url = process.env.LAGBALL_SITE_URL;
const report = (name: string, data: object) => process.stdout.write(`SITE ${name} ${JSON.stringify(data)}\n`);

/** Same viewport and a fresh profile, measured without Lagball. */
async function independently(target: string) {
  const browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    let requests = 0;
    page.on("request", () => requests++);
    await page.goto(target, { waitUntil: "load" });
    await page.waitForTimeout(5000);
    const timing = await page.evaluate(() => ({
      ttfb: performance.getEntriesByType("navigation").map((e) => (e as PerformanceNavigationTiming).responseStart)[0],
      fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
    }));
    return { requests, ...timing };
  } finally {
    await browser.close();
  }
}

test.skipIf(!url)("a real site in every capture mode and an audit", async () => {
  const site = new URL(url as string);
  const dir = mkdtempSync(join(tmpdir(), "lagball-site-"));
  const engine = await createEngine({ dataDir: dir, emit: () => {}, log: pino({ level: "silent" }) });
  const call = async <K extends CommandName>(command: K, input: CommandInput<K>): Promise<CommandOutput<K>> => {
    const response = await engine.handle({ requestId: randomUUIDv7(), command, input });
    if (!response.ok) throw new Error(`${response.error.code}: ${response.error.message}`);
    return response.output as CommandOutput<K>;
  };
  const settled = async (id: string) => {
    for (;;) {
      const { session, manifest } = await call("sessions.get", { id });
      if (["completed", "failed", "cancelled"].includes(session.state)) return { state: session.state, manifest };
      await sleep(200);
    }
  };
  try {
    const projectId = (await call("projects.create", { name: "Site check", description: "" })).id;
    const environmentId = (await call("environments.create", { projectId, name: "live", baseUrl: site.origin })).id;
    for (const mode of ["lightweight", "trace", "cpu"] as const) {
      const config = { ...DEFAULT_CAPTURE, mode, headless: true, maxDurationSec: 8 };
      const path = site.pathname + site.search;
      const { id } = await call("sessions.start", { projectId, environmentId, path, label: mode, config });
      const { state, manifest } = await settled(id);
      const telemetry = await call("telemetry.get", { sessionId: id });
      const requests = await call("network.list", { sessionId: id });
      const trace = await call("trace.query", { sessionId: id, resolutionMs: 0 });
      const cpu = await call("cpu.query", { sessionId: id });
      report(mode, {
        state,
        partial: manifest?.partial,
        browser: manifest?.browser.version,
        requests: requests.length,
        failed: requests.filter((r) => r.state === "failed" || (r.status ?? 0) >= 400).length,
        unfinished: requests.filter((r) => r.endMs === null).length,
        failures: requests
          .filter((r) => r.state === "failed" || (r.status ?? 0) >= 400)
          .map((r) => [r.url, r.status, r.errorText]),
        types: Object.fromEntries([...Map.groupBy(requests, (r) => r.type)].map(([k, v]) => [k, v.length])),
        hosts: [...new Set(requests.map((r) => URL.parse(r.url)?.host))],
        vitals: telemetry?.vitals.map((v) => [v.name, Math.round(v.value * 1000) / 1000]),
        longTasks: trace?.longTasks.length,
        cpuSamples: cpu?.sampleCount,
        findings: (await call("findings.list", { sessionId: id })).map((f) => f.ruleId),
      });
      expect(state).toBe("completed");
      expect(requests.length).toBeGreaterThan(0);
    }
    const audit = await call("audits.run", { projectId, environmentId, path: site.pathname, formFactor: "mobile" });
    const done = await settled(audit.id);
    const result = await call("audits.get", { sessionId: audit.id });
    report("audit", {
      state: done.state,
      lighthouse: result?.categories.map((c) => [c.title, c.score]),
      axe: result?.axe?.violations.map((v) => v.id),
    });
    expect(done.state).toBe("completed");
    report("independent", await independently(site.href));
  } finally {
    await engine.shutdown();
    rmSync(dir, REMOVE);
  }
});
