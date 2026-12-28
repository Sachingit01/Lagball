// An audit is its own session with its own browser.

import { hostText } from "@pulse/analysis";
import { PulseError, type PulseEvent, redactText, type Session, type SessionState } from "@pulse/contracts";
import { runAudit } from "@pulse/lighthouse-runner";
import type { artifactStore, sessionRepository } from "@pulse/storage";
import type { Logger } from "pino";
import { assertTransition, describeHost } from "./recorder.ts";

interface AuditDeps {
  readonly sessions: ReturnType<typeof sessionRepository>;
  readonly artifacts: ReturnType<typeof artifactStore>;
  readonly summarize: (sessionId: string) => Promise<void>;
  readonly emit: (event: PulseEvent) => void;
  readonly log: Logger;
}

export function createAudits({ sessions, artifacts, summarize, emit, log }: AuditDeps) {
  const running = new Map<string, { controller: AbortController; done: Promise<void> }>();

  function move(id: string, state: SessionState): void {
    assertTransition(sessions.get(id).state, state);
    emit({ type: "session.changed", session: sessions.setState(id, state) });
  }

  async function execute(id: string, url: string, formFactor: "mobile" | "desktop", signal: AbortSignal) {
    try {
      move(id, "preparing");
      move(id, "recording");
      const { raw, summary } = await runAudit({ url, formFactor, signal });
      move(id, "stopping");
      move(id, "processing");
      await artifacts.write(id, "lighthouse.json", raw);
      await artifacts.write(id, "audit.json", JSON.stringify({ ...summary, host: hostText(describeHost()) }));
      await summarize(id);
      move(id, summary.runtimeError ? "failed" : "completed");
    } catch (error) {
      if (signal.aborted) {
        await artifacts.deleteSession(id);
        return move(id, "cancelled");
      }
      log.error({ sessionId: id, err: error }, "audit failed");
      await artifacts
        .write(id, "error.txt", redactText((error as Error).message))
        // With a full disk the reason cannot be stored either. The session must still end.
        .catch((cause) => log.error({ sessionId: id, err: cause }, "could not store why the audit failed"));
      move(id, "failed");
    }
  }

  return {
    isRunning: (id: string) => running.has(id),
    isBusy: () => running.size > 0,
    run(input: { projectId: string; environmentId: string; url: string; formFactor: "mobile" | "desktop" }): Session {
      if (running.size) throw new PulseError("conflict", "Another audit is already running");
      const { projectId, environmentId, url, formFactor } = input;
      const session = sessions.create({ projectId, environmentId, label: `Audit (${formFactor})`, kind: "audit" });
      const controller = new AbortController();
      const done = execute(session.id, url, formFactor, controller.signal)
        .catch((error) => log.error({ sessionId: session.id, err: error }, "audit teardown failed"))
        .finally(() => running.delete(session.id));
      running.set(session.id, { controller, done: done.then(() => {}) });
      return session;
    },
    cancel(id: string): void {
      running.get(id)?.controller.abort();
    },
    async shutdown(): Promise<void> {
      for (const { controller } of running.values()) controller.abort();
      await Promise.all([...running.values()].map((job) => job.done));
    },
  };
}
