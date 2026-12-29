// Owns the single debug browser: start, stop, and what happens when the user closes its window.
import { join } from "node:path";
import { launchBrowser, type ManagedBrowser } from "@lagball/browser-manager";
import {
  DEFAULT_CAPTURE,
  type DebugConditions,
  type DebugState,
  LagballError,
  type LagballEvent,
} from "@lagball/contracts";
import { createDebugSession, type DebugSession } from "@lagball/debugger";
import type { Logger } from "pino";

interface StartInput {
  readonly projectId: string;
  readonly url: string;
  readonly conditions: DebugConditions;
  readonly headless: boolean;
  readonly persistProfile: boolean;
}

export function createDebugging({
  profilesDir,
  emit,
  log,
}: {
  readonly profilesDir: string;
  readonly emit: (event: LagballEvent) => void;
  readonly log: Logger;
}) {
  let active: { browser: ManagedBrowser; session: DebugSession; projectId: string } | undefined;
  let starting: Promise<unknown> | undefined;

  async function end(owner: typeof active): Promise<void> {
    if (!owner || active !== owner) return;
    active = undefined;
    owner.session.end();
    emit({ type: "debug", state: null, entries: [], dropped: 0 });
    await owner.browser.close();
  }

  async function open({ projectId, url, conditions, headless, persistProfile }: StartInput): Promise<DebugState> {
    const { device } = conditions;
    const browser = await launchBrowser({
      config: { ...DEFAULT_CAPTURE, device, headless, persistProfile },
      profileDir: join(profilesDir, projectId),
    });
    try {
      const session = await createDebugSession(
        browser,
        { conditions, headless },
        (update) => emit({ type: "debug", ...update }),
        (frame) => emit({ type: "frame", ...frame }),
      );
      const owner = { browser, session, projectId };
      active = owner;
      browser.gone
        .then(() => end(owner))
        .catch((error) => log.error({ err: error }, "could not close the debug browser"));
      // A page that stops at a breakpoint while it loads is not an error, so only the start is awaited.
      await browser.page.goto(url, { waitUntil: "commit", timeout: 30_000 });
      return session.state();
    } catch (error) {
      if (active) await end(active);
      else await browser.close();
      if (error instanceof LagballError) throw error;
      throw new LagballError("browser", `Could not open the page: ${(error as Error).message.split("\n")[0]}`);
    }
  }

  return {
    get isBusy(): boolean {
      return starting !== undefined || active !== undefined;
    },
    get projectId(): string | undefined {
      return active?.projectId;
    },
    get session(): DebugSession {
      if (!active) throw new LagballError("conflict", "No debug browser is open");
      return active.session;
    },
    state: (): DebugState | null => active?.session.state() ?? null,
    async start(input: StartInput): Promise<DebugState> {
      const opening = open(input);
      starting = opening;
      try {
        return await opening;
      } finally {
        starting = undefined;
      }
    },
    stop: () => end(active),
    async shutdown(): Promise<void> {
      // A failed start has already closed its browser and answered its caller.
      await starting?.catch(() => {});
      await end(active);
    },
  };
}
