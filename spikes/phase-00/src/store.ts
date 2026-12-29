import Database from "better-sqlite3";
import { createHash, randomUUIDv7 } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

export interface Artifact {
  readonly name: string;
  readonly data: string | Buffer;
}

function open(dir: string) {
  const db = new Database(join(dir, "lagball-spike.sqlite"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  return db;
}

export function saveSession(dir: string, meta: object, artifacts: readonly Artifact[]): string {
  const id = randomUUIDv7();
  const rows = artifacts.map(({ name, data }) => {
    writeFileSync(join(dir, `${name}.tmp`), data);
    renameSync(join(dir, `${name}.tmp`), join(dir, name));
    return { name, sha256: sha256(data), bytes: Buffer.byteLength(data) };
  });
  const db = open(dir);
  try {
    db.exec(`CREATE TABLE sessions (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, meta TEXT NOT NULL);
      CREATE TABLE artifacts (session_id TEXT NOT NULL REFERENCES sessions(id), name TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY (session_id, name));`);
    const insert = db.prepare("INSERT INTO artifacts VALUES (?, @name, @sha256, @bytes)");
    db.transaction(() => {
      db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(id, new Date().toISOString(), JSON.stringify(meta));
      for (const row of rows) insert.run(id, row);
    })();
  } finally {
    db.close();
  }
  return id;
}

export function reloadSession(dir: string, id: string) {
  const db = open(dir);
  try {
    const session = db.prepare("SELECT id, created_at, meta FROM sessions WHERE id = ?").get(id);
    if (!session) throw new Error(`session ${id} not found`);
    const rows = db.prepare("SELECT name, sha256, bytes FROM artifacts WHERE session_id = ?").all(id) as { name: string; sha256: string; bytes: number }[];
    for (const row of rows) {
      if (sha256(readFileSync(join(dir, row.name))) !== row.sha256) throw new Error(`checksum mismatch: ${row.name}`);
    }
    return { session, artifacts: rows, sqliteVersion: db.prepare("SELECT sqlite_version() AS v").get() };
  } finally {
    db.close();
  }
}
