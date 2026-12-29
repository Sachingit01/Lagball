import { randomUUIDv7 } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createEngine, type Engine } from "./engine.ts";

const dir = mkdtempSync(join(tmpdir(), "lagball-engine-"));
let engine: Engine;
beforeAll(async () => {
  engine = await createEngine({ dataDir: dir, emit: () => {}, log: pino({ level: "silent" }) });
});
afterAll(async () => {
  await engine.shutdown();
  rmSync(dir, { recursive: true, force: true });
});

const call = (command: string, input: unknown = {}) => engine.handle({ requestId: randomUUIDv7(), command, input });

test("health, validation and unknown commands", async () => {
  expect(await call("engine.health")).toMatchObject({ ok: true, output: { status: "ok" } });
  expect(await call("projects.create", { name: "", description: "" })).toMatchObject({
    ok: false,
    error: { code: "invalid_input" },
  });
  expect(await call("shell.exec")).toMatchObject({ ok: false, error: { code: "unsupported" } });
  expect(await call("jobs.cancel", { requestId: randomUUIDv7() })).toMatchObject({ output: { cancelled: false } });
});

test("rejects credential and non-http URLs", async () => {
  const created = await call("projects.create", { name: "P", description: "" });
  if (!created.ok) throw new Error("create failed");
  const projectId = (created.output as { id: string }).id;
  for (const baseUrl of ["file:///etc/passwd", "http://user:pw@host/", "javascript:alert(1)"]) {
    expect(await call("environments.create", { projectId, name: "e", baseUrl })).toMatchObject({ ok: false });
  }
});
