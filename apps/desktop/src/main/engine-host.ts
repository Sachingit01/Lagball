// Owns the engine utility process: request correlation, crash handling and shutdown.
import type { LagballEvent, Request, Response } from "@lagball/contracts";
import { utilityProcess } from "electron";

type EngineMessage = { response: Response } | { event: LagballEvent };

export function createEngineHost(entry: string, dataDir: string, onEvent: (event: LagballEvent) => void) {
  const pending = new Map<string, (response: Response) => void>();
  let child: Electron.UtilityProcess | undefined;
  let stopping = false;

  const failPending = (message: string) => {
    for (const [requestId, resolve] of pending) resolve({ requestId, ok: false, error: { code: "internal", message } });
    pending.clear();
  };

  function start(): Electron.UtilityProcess {
    const spawned = utilityProcess.fork(entry, [dataDir], { serviceName: "lagball-engine", stdio: "inherit" });
    spawned.on("message", (message: EngineMessage) => {
      if ("event" in message) return onEvent(message.event);
      pending.get(message.response.requestId)?.(message.response);
      pending.delete(message.response.requestId);
    });
    spawned.on("exit", (code) => {
      child = undefined;
      failPending(`Engine process exited with code ${code}`);
      if (!stopping) onEvent({ type: "engine.exited" });
    });
    return spawned;
  }

  child = start();
  return {
    send(request: Request): Promise<Response> {
      child ??= start(); // a crashed engine is restarted by the next request
      return new Promise((resolve) => {
        pending.set(request.requestId, resolve);
        child?.postMessage(request);
      });
    },
    async stop(timeoutMs = 20_000): Promise<void> {
      stopping = true;
      const running = child;
      if (!running) {
        stopping = false;
        return;
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          running.kill();
          resolve();
        }, timeoutMs);
        running.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
        running.postMessage("shutdown");
      });
      stopping = false;
    },
  };
}
