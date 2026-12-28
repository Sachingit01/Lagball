import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PulseError } from "@pulse/contracts";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { artifactStore } from "./artifacts.ts";
import { type Db, lockFolder, openDatabase } from "./database.ts";
import { migrations } from "./migrations.ts";
import {
  budgetRepository,
  environmentRepository,
  projectRepository,
  sessionRepository,
  settingsRepository,
} from "./repositories.ts";

let dir: string;
let db: Db;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pulse-storage-"));
  db = openDatabase(join(dir, "db.sqlite"));
});
afterEach(() => {
  db.sqlite.close();
  rmSync(dir, { recursive: true, force: true });
});

const project = () => projectRepository(db).create({ name: "P", description: "" });

describe("storage", () => {
  test("data survives reopen and migrations run once", () => {
    const created = project();
    db.sqlite.close();
    db = openDatabase(join(dir, "db.sqlite"));
    expect(projectRepository(db).list()).toEqual([created]);
  });

  test("duplicate environment name is a conflict and project delete cascades", () => {
    const { id } = project();
    const environments = environmentRepository(db);
    environments.create({ projectId: id, name: "local", baseUrl: "http://localhost:3000" });
    expect(() => environments.create({ projectId: id, name: "local", baseUrl: "http://localhost:1" })).toThrow(
      PulseError,
    );
    projectRepository(db).delete(id);
    expect(environments.list(id)).toEqual([]);
  });

  test("missing rows throw not_found", () => {
    expect(() => projectRepository(db).delete("0190a000-0000-7000-8000-000000000000")).toThrow("not found");
  });

  test("interrupted sessions are failed and active ones cannot be deleted", () => {
    const sessions = sessionRepository(db);
    const session = sessions.create({ projectId: project().id, environmentId: null, label: "x", kind: "recording" });
    expect(() => sessions.delete(session.id)).toThrow("Stop the session");
    expect(sessions.failInterrupted()).toBe(1);
    expect(sessions.get(session.id).state).toBe("failed");
    sessions.delete(session.id);
  });

  test("settings merge", () => {
    const settings = settingsRepository(db);
    settings.update({ theme: "light" });
    expect(settings.update({ layout: { a: 1 } })).toEqual({
      theme: "light",
      layout: { a: 1 },
      firstParty: [],
      storageWarnGb: 5,
    });
  });

  test("artifacts are checksummed, path-safe and reconciled", async () => {
    const store = artifactStore(db, join(dir, "artifacts"));
    const session = sessionRepository(db).create({
      projectId: project().id,
      environmentId: null,
      label: "",
      kind: "recording",
    });
    await store.write(session.id, "a.json", "{}");
    expect((await store.read(session.id, "a.json")).toString()).toBe("{}");
    await expect(store.write(session.id, "../evil", "x")).rejects.toThrow("Unsafe");
    writeFileSync(join(dir, "artifacts", session.id, "a.json"), "tampered");
    await expect(store.read(session.id, "a.json")).rejects.toThrow("Checksum");
    projectRepository(db).delete(session.projectId);
    await store.reconcile();
    await expect(store.write(session.id, "b.json", "{}")).rejects.toThrow();
  });

  test("a version 3 database keeps its sessions after the upgrade", () => {
    const path = join(dir, "old.sqlite");
    const old = new Database(path);
    for (const sql of migrations.slice(0, 3)) old.exec(sql);
    old.pragma("user_version = 3");
    const [p, s, at] = [
      "019b0000-0000-7000-8000-000000000001",
      "019b0000-0000-7000-8000-000000000002",
      "2026-01-01T00:00:00.000Z",
    ];
    old.exec(`INSERT INTO projects (id, name, description, created_at, updated_at) VALUES ('${p}', 'Old', '', '${at}', '${at}');
      INSERT INTO sessions (id, project_id, kind, state, label, created_at, updated_at)
      VALUES ('${s}', '${p}', 'recording', 'completed', 'kept', '${at}', '${at}');`);
    old.close();
    const upgraded = openDatabase(path);
    expect(sessionRepository(upgraded).get(s)).toMatchObject({
      label: "kept",
      release: "",
      pinned: false,
      groupId: null,
      conditions: null,
    });
    upgraded.sqlite.close();
  });

  test("records created in the same millisecond keep their order", () => {
    const { id } = project();
    const names = Array.from({ length: 30 }, (_, i) => `Budget ${i}`);
    const rest = { metric: "LCP", resourceType: null, urlContains: null, warn: 1, fail: 2 } as const;
    for (const name of names) {
      budgetRepository(db).create(id, { ...rest, name, kind: "absolute", missing: "incomplete" });
    }
    expect(
      budgetRepository(db)
        .list(id)
        .map((b) => b.name),
    ).toEqual(names);
  });

  test("a damaged database is reported with what to do, and left alone", () => {
    const path = join(dir, "damaged.sqlite");
    writeFileSync(path, "this is not a database, and it is longer than a header ".repeat(50));
    expect(() => openDatabase(path)).toThrow(/damaged.*backups/);
  });

  test("a data folder has one owner at a time", () => {
    const path = join(dir, "engine.lock");
    const lock = lockFolder(path);
    expect(() => lockFolder(path)).toThrow("already using this data folder");
    lock.release();
    lockFolder(path).release();
  });

  test("reading while the session is deleted says not found, a lost file is an error", async () => {
    const store = artifactStore(db, join(dir, "artifacts"));
    const { id } = sessionRepository(db).create({
      projectId: project().id,
      environmentId: null,
      label: "",
      kind: "recording",
    });
    await store.write(id, "manifest.json", "{}");
    rmSync(join(dir, "artifacts", id, "manifest.json"));
    await expect(store.read(id, "manifest.json")).rejects.toThrow("ENOENT");
    const reading = store.read(id, "manifest.json");
    const deleting = store.deleteSession(id);
    await expect(reading).rejects.toMatchObject({ code: "not_found" });
    await expect(store.read(id, "manifest.json")).rejects.toMatchObject({ code: "not_found" });
    await deleting;
  });

  test("a file can be read while it is replaced", async () => {
    const store = artifactStore(db, join(dir, "artifacts"));
    const { id } = sessionRepository(db).create({
      projectId: project().id,
      environmentId: null,
      label: "",
      kind: "recording",
    });
    await store.write(id, "manifest.json", "0");
    let writing = true;
    const write = async () => {
      for (let i = 1; i <= 200; i++) await store.write(id, "manifest.json", String(i));
      writing = false;
    };
    const read = async () => {
      while (writing) expect(Number(await store.read(id, "manifest.json"))).toBeGreaterThanOrEqual(0);
    };
    await Promise.all([write(), read(), read(), read()]);
    expect((await store.read(id, "manifest.json")).toString()).toBe("200");
  });

  test("a stream over its limit, or one that fails, leaves no file", async () => {
    const store = artifactStore(db, join(dir, "artifacts"));
    const { id } = sessionRepository(db).create({
      projectId: project().id,
      environmentId: null,
      label: "",
      kind: "recording",
    });
    const write = (limit: number) =>
      store.writeStream(id, "heap-1.heapsnapshot", limit, async (chunk) => {
        await chunk("12345");
        await chunk("67890");
      });
    await expect(write(8)).rejects.toThrow("exceeds");
    expect(store.list(id)).toEqual([]);
    expect(await write(10)).toBe(10);
    expect((await store.read(id, "heap-1.heapsnapshot")).toString()).toBe("1234567890");
  });
});
