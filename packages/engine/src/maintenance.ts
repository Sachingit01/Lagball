// Disk usage, retention and database backup.
import { mkdir, readdir, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import type { CommandOutput } from "@lagball/contracts";
import type { artifactStore, Db, projectRepository, sessionRepository, settingsRepository } from "@lagball/storage";

interface MaintenanceDeps {
  readonly db: Db;
  readonly dataDir: string;
  readonly projects: ReturnType<typeof projectRepository>;
  readonly sessions: ReturnType<typeof sessionRepository>;
  readonly artifacts: ReturnType<typeof artifactStore>;
  readonly settings: ReturnType<typeof settingsRepository>;
  readonly deleteSession: (id: string) => Promise<void>;
}

export function createMaintenance(deps: MaintenanceDeps) {
  const { db, dataDir, projects, sessions, artifacts } = deps;
  return {
    async usage(): Promise<CommandOutput<"storage.usage">> {
      const sizes = artifacts.sizes();
      const total = (values: Iterable<number>) => [...values].reduce((n, v) => n + v, 0);
      const names = (await readdir(dataDir)).filter((name) => name.startsWith("pulse.sqlite"));
      const files = await Promise.all(names.map((name) => stat(join(dataDir, name))));
      const disk = await statfs(dataDir);
      return {
        databaseBytes: total(files.map((f) => f.size)),
        artifactBytes: total(sizes.values()),
        freeBytes: disk.bavail * disk.bsize,
        warnBytes: deps.settings.get().storageWarnGb * 2 ** 30,
        projects: projects.list().map(({ id, name }) => {
          const owned = sessions.list(id);
          return {
            projectId: id,
            name,
            sessions: owned.length,
            bytes: total(owned.map((s) => sizes.get(s.id) ?? 0)),
          };
        }),
      };
    },
    async prune(projectId: string, olderThanDays: number, dryRun: boolean): Promise<CommandOutput<"storage.prune">> {
      const cutoff = new Date(Date.now() - olderThanDays * 86_400_000).toISOString();
      const sizes = artifacts.sizes();
      const old = sessions
        .list(projectId)
        .filter((s) => ["completed", "failed", "cancelled"].includes(s.state) && !s.pinned && s.createdAt < cutoff);
      if (!dryRun) for (const { id } of old) await deps.deleteSession(id);
      return { sessions: old.length, bytes: old.reduce((n, s) => n + (sizes.get(s.id) ?? 0), 0) };
    },
    /** SQLite's online backup: consistent while the database is open, unlike copying the file. */
    async backup(): Promise<CommandOutput<"storage.backup">> {
      const folder = join(dataDir, "backups");
      await mkdir(folder, { recursive: true, mode: 0o700 });
      const path = join(folder, `lagball-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`);
      await db.sqlite.backup(path);
      return { path, bytes: (await stat(path)).size };
    },
  };
}
