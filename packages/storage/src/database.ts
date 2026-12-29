import { LagballError } from "@lagball/contracts";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrations } from "./migrations.ts";

export type Db = ReturnType<typeof openDatabase>;

/**
 * Holds an exclusive lock on the data folder. Two engines would mark each other's sessions as interrupted.
 * The operating system releases the lock when the process ends, also after a crash.
 */
export function lockFolder(path: string): { release: () => void } {
  const lock = new Database(path, { timeout: 0 });
  try {
    lock.exec("BEGIN EXCLUSIVE");
  } catch (cause) {
    lock.close();
    throw new LagballError("conflict", "Another Lagball is already using this data folder. Close it first.", { cause });
  }
  return { release: () => void lock.close() };
}

export function openDatabase(path: string) {
  try {
    return open(path);
  } catch (cause) {
    const { code } = cause as { code?: string };
    if (code !== "SQLITE_NOTADB" && code !== "SQLITE_CORRUPT") throw cause;
    throw new LagballError(
      "storage",
      `The database is damaged: ${path}. Move it away, and restore a copy from the "backups" folder if there is one.`,
      { cause },
    );
  }
}

function open(path: string) {
  const sqlite = new Database(path);
  try {
    return prepare(sqlite);
  } catch (error) {
    // Windows cannot move or delete a file that is still open.
    sqlite.close();
    throw error;
  }
}

function prepare(sqlite: Database.Database) {
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  const version = sqlite.pragma("user_version", { simple: true }) as number;
  if (version > migrations.length) {
    throw new LagballError("storage", `Database schema ${version} is newer than this Lagball build supports`);
  }
  migrations.slice(version).forEach((sql, offset) => {
    sqlite.transaction(() => {
      sqlite.exec(sql);
      sqlite.pragma(`user_version = ${version + offset + 1}`);
    })();
  });
  return Object.assign(drizzle(sqlite), { sqlite });
}
