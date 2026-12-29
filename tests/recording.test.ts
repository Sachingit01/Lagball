// Real Chrome against the controlled fixture, driven through the public engine protocol.
import { randomUUIDv7 } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { CommandInput, CommandName, CommandOutput, LagballEvent, Session } from "@lagball/contracts";
import { DEFAULT_CAPTURE } from "@lagball/contracts";
import { analyzeEvents } from "@paulirish/trace_engine/analyze-trace.mjs";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { BLOCKING_FN, startFixture } from "../fixtures/site.ts";
import { createEngine, type Engine } from "../packages/engine/src/engine.ts";
import { hasRequests } from "./lab-engine.ts";
import { descendants, REMOVE } from "./platform.ts";

const dir = mkdtempSync(join(tmpdir(), "lagball-e2e-"));
const events: LagballEvent[] = [];
let engine: Engine;
let fixture: Awaited<ReturnType<typeof startFixture>>;
let projectId: string;
let environmentId: string;

async function call<K extends CommandName>(command: K, input: CommandInput<K>): Promise<CommandOutput<K>> {
  const response = await engine.handle({ requestId: randomUUIDv7(), command, input });
  if (!response.ok) throw new Error(`${response.error.code}: ${response.error.message}`);
  return response.output as CommandOutput<K>;
}

const traffic = (id: string) => expect.poll(() => hasRequests(events, id), { timeout: 20_000 }).toBe(true);

async function settled(id: string): Promise<Session> {
  for (;;) {
    const { session } = await call("sessions.get", { id });
    if (["completed", "failed", "cancelled"].includes(session.state)) return session;
    await sleep(100);
  }
}

const record = (config: Partial<typeof DEFAULT_CAPTURE>, path = "/") =>
  call("sessions.start", {
    projectId,
    environmentId,
    path,
    label: "",
    config: { ...DEFAULT_CAPTURE, headless: true, maxDurationSec: 4, ...config },
  });

const chromeProcesses = () => descendants("--remote-debugging-pipe");

beforeAll(async () => {
  fixture = await startFixture();
  engine = await createEngine({ dataDir: dir, emit: (e) => events.push(e), log: pino({ level: "silent" }) });
  projectId = (await call("projects.create", { name: "Fixture", description: "" })).id;
  environmentId = (await call("environments.create", { projectId, name: "local", baseUrl: fixture.url })).id;
});
afterAll(async () => {
  await engine.shutdown();
  await fixture.close();
  rmSync(dir, REMOVE);
});

describe("recording", () => {
  test("lightweight: vitals, network and findings from real Chrome", async () => {
    const { id } = await record({});
    await expect(record({})).rejects.toThrow("already running");
    expect((await settled(id)).state).toBe("completed");

    const telemetry = await call("telemetry.get", { sessionId: id });
    const vitals = Object.fromEntries(telemetry?.vitals.map((v) => [v.name, v.value]) ?? []);
    expect(Object.keys(vitals).sort()).toEqual(["CLS", "FCP", "LCP", "TTFB"]); // no interaction, so no INP
    expect(vitals.LCP).toBeGreaterThanOrEqual(300);
    expect(telemetry?.marks.some((m) => m.kind === "longtask" && m.durationUs >= 190_000)).toBe(true);
    expect(telemetry?.marks.every((m) => m.t > -1_000 && m.t < 6_000_000)).toBe(true);
    expect(new Set(telemetry?.samples.map((s) => s.name))).toEqual(
      new Set(["js-heap-used", "dom-nodes", "task-occupancy", "raf-cadence"]),
    );
    expect(telemetry?.console[0]?.text).toContain("password=REDACTED");
    expect(JSON.stringify(telemetry)).not.toContain("s3cret");

    const requests = await call("network.list", { sessionId: id });
    expect(requests.find((r) => r.status === 302)?.state).toBe("redirected");
    expect(requests.find((r) => r.url.includes("/drop"))?.state).toBe("failed");
    const blocked = requests.find((r) => r.url.includes("cors=1"));
    expect(blocked?.url).toContain("localhost");
    expect(blocked?.state).toBe("failed");
    expect(requests.find((r) => r.url.includes("/missing"))?.status).toBe(404);
    const image = requests.find((r) => r.url.includes("/image.svg"));
    expect(image?.phases?.wait).toBeGreaterThanOrEqual(290);
    expect(image?.startMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(requests)).not.toContain("s3cret");
    expect((await call("network.export", { sessionId: id })).json).not.toContain("s3cret");

    const findings = await call("findings.list", { sessionId: id });
    expect(findings.map((f) => f.ruleId)).toEqual(expect.arrayContaining(["long-tasks", "failed-requests"]));
    const { manifest } = await call("sessions.get", { id });
    expect(manifest?.stopReason).toBe("duration");
    expect(manifest?.partial).toEqual([]);
    expect(events.some((e) => e.type === "live" && e.samples.length > 0)).toBe(true);
    expect(chromeProcesses()).toEqual([]);
  });

  test("warm cache revalidates the stylesheet", async () => {
    const { id } = await record({ cache: "warm" });
    await settled(id);
    const requests = await call("network.list", { sessionId: id });
    expect(requests.find((r) => r.url.includes("style.css"))?.cache).toBe("revalidated");
    expect(requests.find((r) => r.url.includes("pixel.svg"))?.cache).not.toBeNull();
  });

  test("device, CPU and network settings take effect", async () => {
    const { id } = await record({ device: "mobile", network: "slow4g", cpuSlowdown: 4, maxDurationSec: 6 });
    await settled(id);
    const requests = await call("network.list", { sessionId: id });
    const document = requests.find((r) => r.type === "Document");
    expect((document?.endMs ?? 0) - (document?.startMs ?? 0)).toBeGreaterThanOrEqual(140);
    expect(document?.requestHeaders).toBeDefined();
  });

  // Other programs can hold up the unthrottled loop. A missing slowdown fails every attempt.
  test("emulation is visible to the page", { retry: 2 }, async () => {
    const logged = async (config: Partial<typeof DEFAULT_CAPTURE>) => {
      const { id } = await record(config);
      await settled(id);
      const telemetry = await call("telemetry.get", { sessionId: id });
      const read = (tag: string) => telemetry?.console.find((c) => c.text.startsWith(tag))?.text.slice(tag.length + 1);
      return { env: read("fixture-env"), loopMs: Number(read("fixture-loop")), visit: read("fixture-visit") };
    };
    const desktop = await logged({});
    const mobile = await logged({ device: "mobile", cpuSlowdown: 6, locale: "de-DE", timezone: "Asia/Tokyo" });
    expect(desktop.env).toBe("1366 1 false en-US UTC true");
    expect(mobile.env).toBe("412 2.625 true de-DE Asia/Tokyo true");
    expect(mobile.loopMs).toBeGreaterThan(desktop.loopMs * 2);
  });

  test("a project profile keeps cookies until it is cleared", async () => {
    const visit = async (persistProfile: boolean) => {
      const { id } = await record({ persistProfile });
      await settled(id);
      const telemetry = await call("telemetry.get", { sessionId: id });
      return telemetry?.console.find((c) => c.text.startsWith("fixture-visit"))?.text.split(" ")[1];
    };
    expect(await visit(true)).toBe("first");
    expect(await visit(true)).toBe("returning");
    expect(await visit(false)).toBe("first");
    await call("profiles.clear", { projectId });
    expect(await visit(true)).toBe("first");
  });

  test("trace mode yields slices and long tasks on the recording clock", async () => {
    const { id } = await record({ mode: "trace" });
    expect((await settled(id)).state).toBe("completed");
    const view = await call("trace.query", { sessionId: id, resolutionMs: 1 });
    const longest = Math.max(...(view?.longTasks.map((t) => t.durationMs) ?? []));
    expect(longest).toBeGreaterThanOrEqual(195);
    expect(view?.slices.some((s) => s.category === "layout")).toBe(true);
    expect(view?.longTasks.every((t) => t.startMs > 0 && t.startMs < 4000)).toBe(true);
    expect(await call("cpu.query", { sessionId: id })).toBeNull();

    // Reconcile long tasks with the DevTools trace engine on the same file.
    const raw = JSON.parse(readFileSync(join(dir, "artifacts", id, "trace.json"), "utf8"));
    const { parsedTrace } = await analyzeEvents(raw.traceEvents);
    // They also report other processes and threads, so compare the thread that ran the page's scripts.
    const thread = (e: { pid: number; tid: number }) => `${e.pid}/${e.tid}`;
    const pages = new Set<string>(
      raw.traceEvents
        .filter((e: { name: string; args?: object }) => {
          return e.name === "EvaluateScript" && JSON.stringify(e.args).includes(fixture.url);
        })
        .map(thread),
    );
    expect(pages.size).toBe(1);
    // What ended before the recording started is not shown by Lagball.
    const { startSeconds } = JSON.parse(readFileSync(join(dir, "artifacts", id, "manifest.json"), "utf8"));
    const onClock = (us: number) => us / 1000 - startSeconds * 1000;
    const theirs = (parsedTrace.data.Warnings.perWarning.get("LONG_TASK") ?? [])
      .filter((e) => pages.has(thread(e)) && onClock(e.ts + e.dur) >= 0)
      .map((e) => [Math.round(onClock(e.ts)), Math.round(e.dur / 1000)]);
    const ours = view?.longTasks.map((t) => [Math.round(t.startMs), Math.round(t.durationMs)]);
    expect(theirs.sort(([a = 0], [b = 0]) => a - b)).toEqual(ours);
  });

  // Sampling is late or stretched while other programs use the processor. A wrong attribution fails every attempt.
  test("cpu mode attributes time to the blocking function", { retry: 2 }, async () => {
    const { id } = await record({ mode: "cpu" });
    await settled(id);
    const cpu = await call("cpu.query", { sessionId: id });
    const fn = cpu?.functions.find((f) => f.name === BLOCKING_FN);
    expect(fn?.totalMs).toBeGreaterThan(150);
    expect(fn?.totalMs).toBeLessThan(260);
  });

  test("stop keeps data, cancel discards it", async () => {
    const first = await record({ maxDurationSec: 60 });
    await traffic(first.id);
    await call("sessions.stop", { id: first.id });
    await call("sessions.stop", { id: first.id });
    expect((await settled(first.id)).state).toBe("completed");

    const second = await record({ maxDurationSec: 60 });
    await traffic(second.id);
    await call("sessions.cancel", { id: second.id });
    expect((await settled(second.id)).state).toBe("cancelled");
    // Periodically saved data goes too.
    expect(await call("telemetry.get", { sessionId: second.id })).toBeNull();
    expect(await call("network.list", { sessionId: second.id })).toEqual([]);
    expect(chromeProcesses()).toEqual([]);
  });

  test("a killed browser ends the session as failed with partial data", async () => {
    const { id } = await record({ maxDurationSec: 60 });
    await traffic(id);
    for (const pid of chromeProcesses()) process.kill(pid, "SIGKILL");
    expect((await settled(id)).state).toBe("failed");
    const { manifest } = await call("sessions.get", { id });
    expect(manifest?.partial.length).toBeGreaterThan(0);
    expect((await call("network.list", { sessionId: id })).length).toBeGreaterThan(0);
  });

  test("an unreachable target fails with the reason", async () => {
    await call("environments.create", { projectId, name: "dead", baseUrl: "http://127.0.0.1:1/" });
    const dead = (await call("environments.list", { projectId })).find((e) => e.name === "dead");
    const { id } = await call("sessions.start", {
      projectId,
      environmentId: dead?.id ?? "",
      path: "/",
      label: "",
      config: { ...DEFAULT_CAPTURE, headless: true, maxDurationSec: 10 },
    });
    expect((await settled(id)).state).toBe("failed");
    expect((await call("sessions.get", { id })).manifest?.partial[0]).toContain("ERR_");
  });

  test("audit: Lighthouse and axe results match the raw report", async () => {
    const { id } = await call("audits.run", { projectId, environmentId, path: "/", formFactor: "desktop" });
    expect((await settled(id)).state).toBe("completed");
    const audit = await call("audits.get", { sessionId: id });
    const raw = JSON.parse((await call("audits.raw", { sessionId: id })).json);
    expect(audit?.categories.find((c) => c.id === "performance")?.score).toBe(raw.categories.performance.score);
    expect(audit?.throttlingMethod).toBe("simulate");
    expect(audit?.axe?.violations.map((v) => v.id)).toContain("image-alt");
    const findings = await call("findings.list", { sessionId: id });
    expect(findings.find((f) => f.ruleId === "axe-image-alt")?.basis).toBe("measured");
    expect(chromeProcesses()).toEqual([]);
  });
});
