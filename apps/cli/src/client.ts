// The engine as the CLI uses it: the same commands the desktop app sends, without Electron.
import { randomUUIDv7 } from "node:crypto";
import { resolve } from "node:path";
import {
  type BudgetResult,
  type CommandInput,
  type CommandName,
  type CommandOutput,
  LagballError,
  type Manifest,
  type Session,
} from "@lagball/contracts";
import { createEngine } from "@lagball/engine";
import pino from "pino";
import { type Config, captureOf } from "./config.ts";

const isFinished = (s: Session) => ["completed", "failed", "cancelled"].includes(s.state);

export interface Finished {
  readonly session: Session;
  readonly manifest: Manifest | null;
}

export async function connect(config: Config, configDir: string, progress: (line: string) => void) {
  const waiting = new Map<string, (session: Session) => void>();
  const engine = await createEngine({
    dataDir: resolve(configDir, config.dataDir),
    // stdout is for results only.
    log: pino({ level: "error" }, pino.destination(2)),
    emit(event) {
      if (event.type === "session.changed" && isFinished(event.session)) waiting.get(event.session.id)?.(event.session);
    },
  });
  async function call<K extends CommandName>(command: K, input: CommandInput<K>): Promise<CommandOutput<K>> {
    const response = await engine.handle({ requestId: randomUUIDv7(), command, input });
    if (!response.ok) throw new LagballError(response.error.code, response.error.message);
    return response.output as CommandOutput<K>;
  }

  const project =
    (await call("projects.list", {})).find((p) => p.name === config.project) ??
    (await call("projects.create", { name: config.project, description: "" }));
  const projectId = project.id;
  const { href } = new URL(config.baseUrl);
  const environments = await call("environments.list", { projectId });
  const environment =
    environments.find((e) => new URL(e.baseUrl).href === href) ??
    (await call("environments.create", { projectId, name: href.slice(0, 120), baseUrl: config.baseUrl }));
  const target = { projectId, environmentId: environment.id };

  async function finish(started: Session): Promise<Finished> {
    const { promise, resolve: done } = Promise.withResolvers<Session>();
    waiting.set(started.id, done);
    // It may have ended before the listener was added.
    const now = (await call("sessions.get", { id: started.id })).session;
    const session = isFinished(now) ? now : await promise;
    waiting.delete(started.id);
    const { manifest } = await call("sessions.get", { id: started.id });
    progress(
      `${session.label || session.kind}: ${session.state}${manifest?.partial.length ? ` (${manifest.partial.join("; ")})` : ""}`,
    );
    return { session, manifest };
  }

  return {
    call,
    projectId,
    async record(path: string, label: string, release: string, scenarioId?: string): Promise<Finished> {
      const session = await call("sessions.start", {
        ...target,
        path,
        label,
        config: captureOf(config),
        ...(scenarioId ? { scenarioId } : {}),
      });
      if (release) await call("sessions.update", { id: session.id, release });
      return finish(session);
    },
    async audit(path: string, formFactor: "mobile" | "desktop"): Promise<Finished> {
      return finish(await call("audits.run", { ...target, path, formFactor }));
    },
    /** The stored journey for a scenario of the config. A changed definition becomes a new revision. */
    async scenario(definition: Config["scenarios"][number]): Promise<string> {
      const found = (await call("scenarios.list", { projectId })).find((s) => s.definition.name === definition.name);
      if (!found) return (await call("scenarios.create", { projectId, definition })).id;
      if (JSON.stringify(found.definition) !== JSON.stringify(definition)) {
        await call("scenarios.update", { id: found.id, definition });
      }
      return found.id;
    },
    /** Evaluates the budgets of the config. Others that exist in the data folder are left alone and ignored. */
    async budgets(sessionIds: string[], baselineIds: string[]): Promise<BudgetResult[]> {
      const stored = new Map((await call("budgets.list", { projectId })).map((b) => [b.name, b.id]));
      for (const budget of config.budgets) {
        const id = stored.get(budget.name);
        await (id ? call("budgets.update", { id, budget }) : call("budgets.create", { projectId, budget }));
      }
      if (!config.budgets.length) return [];
      const names = new Set(config.budgets.map((b) => b.name));
      return (await call("budgets.evaluate", { sessionIds, baselineIds })).filter((r) => names.has(r.budget.name));
    },
    /** Sessions by release name, by id, or "pinned". */
    async select(selector: string): Promise<string[]> {
      const sessions = (await call("sessions.list", { projectId })).filter(
        (s) => isFinished(s) && s.state !== "cancelled",
      );
      const found = sessions.filter((s) =>
        selector === "pinned" ? s.pinned : s.release === selector || selector.split(",").includes(s.id),
      );
      if (!found.length) throw new Error(`No finished session matches "${selector}"`);
      return found.map((s) => s.id);
    },
    close: () => engine.shutdown(),
  };
}
export type Client = Awaited<ReturnType<typeof connect>>;
