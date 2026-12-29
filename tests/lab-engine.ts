// Shared setup for tests that drive the engine against the lab fixture.
import { randomUUIDv7 } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type CaptureConfig,
  type CommandInput,
  type CommandName,
  type CommandOutput,
  DEFAULT_CAPTURE,
  type LagballEvent,
  type Session,
} from "@lagball/contracts";
import pino from "pino";
import { startLab } from "../fixtures/lab.ts";
import { createEngine } from "../packages/engine/src/engine.ts";
import { REMOVE } from "./platform.ts";

/** True once a recording has seen traffic. How soon that is depends on the computer, so no fixed time fits all. */
export const hasRequests = (events: readonly LagballEvent[], sessionId: string): boolean =>
  events.some((e) => e.type === "live" && e.sessionId === sessionId && e.requests > 0);

export async function labEngine() {
  const dir = mkdtempSync(join(tmpdir(), "lagball-lab-"));
  const lab = await startLab();
  const events: LagballEvent[] = [];
  const engine = await createEngine({ dataDir: dir, emit: (e) => events.push(e), log: pino({ level: "silent" }) });

  async function call<K extends CommandName>(command: K, input: CommandInput<K>): Promise<CommandOutput<K>> {
    const response = await engine.handle({ requestId: randomUUIDv7(), command, input });
    if (!response.ok) throw new Error(`${response.error.code}: ${response.error.message}`);
    return response.output as CommandOutput<K>;
  }
  const { id: projectId } = await call("projects.create", { name: "Lab fixture", description: "" });
  const environment = await call("environments.create", { projectId, name: "local", baseUrl: lab.url });

  const config = (change: Partial<CaptureConfig> = {}): CaptureConfig => ({
    ...DEFAULT_CAPTURE,
    headless: true,
    maxDurationSec: 4,
    ...change,
  });
  const at = (path: string) => ({ projectId, environmentId: environment.id, path });
  const wait = async (done: () => Promise<boolean>) => {
    while (!(await done())) await new Promise((resolve) => setTimeout(resolve, 50));
  };
  async function settled(id: string): Promise<Session> {
    let session = (await call("sessions.get", { id })).session;
    await wait(async () => {
      session = (await call("sessions.get", { id })).session;
      return ["completed", "failed", "cancelled"].includes(session.state);
    });
    return session;
  }
  return {
    dir,
    lab,
    events,
    engine,
    projectId,
    call,
    config,
    at,
    wait,
    settled,
    async record(path: string, change: Partial<CaptureConfig> = {}): Promise<Session> {
      return settled((await call("sessions.start", { ...at(path), label: "", config: config(change) })).id);
    },
    /** Waits until every run of a group finished and returns them oldest first. */
    async group(id: string, total: number): Promise<Session[]> {
      let runs: Session[] = [];
      await wait(async () => {
        runs = (await call("sessions.list", { projectId })).filter((s) => s.groupId === id);
        return runs.length === total && runs.every((s) => ["completed", "failed", "cancelled"].includes(s.state));
      });
      return runs.reverse();
    },
    async close(): Promise<void> {
      await engine.shutdown();
      await lab.close();
      rmSync(dir, REMOVE);
    },
  };
}
