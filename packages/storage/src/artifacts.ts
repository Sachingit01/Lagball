// Raw artifacts live on disk; SQLite keeps name, size and checksum.

import { createHash } from "node:crypto";
import { renameSync } from "node:fs";
import { type FileHandle, mkdir, open, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Id, PulseError } from "@pulse/contracts";
import { and, eq } from "drizzle-orm";
import type { Db } from "./database.ts";
import { artifacts, sessions } from "./schema.ts";

const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const SAFE_NAME = /^[a-z0-9][a-z0-9._-]{0,80}$/;

export function artifactStore(db: Db, root: string) {
  const dir = (sessionId: string) => join(root, Id.parse(sessionId));
  const path = (sessionId: string, name: string) => {
    if (!SAFE_NAME.test(name)) throw new PulseError("invalid_input", "Unsafe artifact name");
    return join(dir(sessionId), name);
  };
  const row = (sessionId: string, name: string) =>
    db
      .select()
      .from(artifacts)
      .where(and(eq(artifacts.sessionId, sessionId), eq(artifacts.name, name)))
      .get();

  /** Puts the finished temp file in place. Synchronous, so no reader in this process sees file and record disagree. */
  function publish(sessionId: string, name: string, checksum: string, bytes: number): void {
    const target = path(sessionId, name);
    renameSync(`${target}.tmp`, target);
    db.transaction((tx) => {
      tx.delete(artifacts)
        .where(and(eq(artifacts.sessionId, sessionId), eq(artifacts.name, name)))
        .run();
      tx.insert(artifacts)
        .values({ sessionId, name, sha256: checksum, bytes, createdAt: new Date().toISOString() })
        .run();
    });
  }

  return {
    /** Stored bytes per session. */
    sizes: (): Map<string, number> => {
      const totals = new Map<string, number>();
      for (const { sessionId, bytes } of db.select().from(artifacts).all()) {
        totals.set(sessionId, (totals.get(sessionId) ?? 0) + bytes);
      }
      return totals;
    },
    list: (sessionId: string) => db.select().from(artifacts).where(eq(artifacts.sessionId, sessionId)).all(),
    async write(sessionId: string, name: string, data: string | Buffer): Promise<void> {
      const target = path(sessionId, name);
      const buffer = Buffer.from(data);
      await mkdir(dir(sessionId), { recursive: true, mode: 0o700 });
      await writeFile(`${target}.tmp`, buffer, { mode: 0o600 });
      publish(sessionId, name, sha256(buffer), buffer.length);
    },
    /** For data that is too large to hold in memory. Nothing is kept unless `produce` succeeds. */
    async writeStream(
      sessionId: string,
      name: string,
      maxBytes: number,
      produce: (write: (chunk: string) => Promise<void>) => Promise<void>,
    ): Promise<number> {
      const target = path(sessionId, name);
      await mkdir(dir(sessionId), { recursive: true, mode: 0o700 });
      const hash = createHash("sha256");
      let bytes = 0;
      let file: FileHandle | undefined;
      try {
        file = await open(`${target}.tmp`, "w", 0o600);
        const out = file;
        await produce(async (chunk) => {
          const buffer = Buffer.from(chunk);
          bytes += buffer.length;
          if (bytes > maxBytes) throw new PulseError("storage", `${name} exceeds ${Math.round(maxBytes / 2 ** 20)} MB`);
          hash.update(buffer);
          await out.write(buffer);
        });
        await file.close();
        file = undefined;
        publish(sessionId, name, hash.digest("hex"), bytes);
      } catch (error) {
        await file?.close();
        await rm(`${target}.tmp`, { force: true });
        throw error;
      }
      return bytes;
    },
    async read(sessionId: string, name: string): Promise<Buffer> {
      for (;;) {
        const record = row(sessionId, name);
        if (!record) throw new PulseError("not_found", `Session has no ${name}`);
        const [read] = await Promise.allSettled([readFile(path(sessionId, name))]);
        if (read.status === "fulfilled" && sha256(read.value) === record.sha256) return read.value;
        // A running recording may have replaced or deleted the file meanwhile. Then the new record counts.
        if (row(sessionId, name)?.sha256 !== record.sha256) continue;
        throw read.status === "rejected" ? read.reason : new PulseError("storage", `Checksum mismatch for ${name}`);
      }
    },
    async deleteSession(sessionId: string): Promise<void> {
      // The list goes first, so nobody is pointed to a file that is about to disappear.
      db.delete(artifacts).where(eq(artifacts.sessionId, sessionId)).run();
      await rm(dir(sessionId), { recursive: true, force: true });
    },
    /** Crash recovery: drop temp files and folders whose session no longer exists. */
    async reconcile(): Promise<void> {
      await mkdir(root, { recursive: true, mode: 0o700 });
      const known = new Set(
        db
          .select({ id: sessions.id })
          .from(sessions)
          .all()
          .map((s) => s.id),
      );
      for (const entry of await readdir(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !Id.safeParse(entry.name).success) continue;
        const folder = join(root, entry.name);
        if (!known.has(entry.name)) await rm(folder, { recursive: true, force: true });
        else {
          for (const file of await readdir(folder)) {
            if (file.endsWith(".tmp")) await rm(join(folder, file));
          }
        }
      }
    },
  };
}
