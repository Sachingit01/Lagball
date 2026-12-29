// Validates a request, runs its handler with a cancellable signal and shapes the reply.
import {
  type CommandName,
  type CommandOutput,
  type CommandParsed,
  commands,
  isCommandName,
  LagballError,
  Request,
  type Response,
  type WireError,
} from "@lagball/contracts";
import type { Logger } from "pino";

export type Handlers = {
  [K in CommandName]: (input: CommandParsed<K>, signal: AbortSignal) => CommandOutput<K> | Promise<CommandOutput<K>>;
};

function toWireError(error: unknown): WireError {
  if (error instanceof LagballError) return { code: error.code, message: error.message };
  return { code: "internal", message: error instanceof Error ? error.message : String(error) };
}

export function createRouter(handlers: (jobs: Map<string, AbortController>) => Handlers, log: Logger) {
  const jobs = new Map<string, AbortController>();
  const table = handlers(jobs);

  async function run(request: Request, signal: AbortSignal): Promise<unknown> {
    const { command } = request;
    if (!isCommandName(command)) throw new LagballError("unsupported", `Unknown command: ${command}`);
    const input = commands[command].input.safeParse(request.input);
    if (!input.success) {
      const issue = input.error.issues[0];
      throw new LagballError("invalid_input", `${issue?.path.join(".") || "input"}: ${issue?.message}`);
    }
    // The handler table is keyed by the same command, which TypeScript cannot correlate on its own.
    const handler = table[command] as (input: unknown, signal: AbortSignal) => unknown;
    return handler(input.data, signal);
  }

  return {
    jobs,
    async handle(message: unknown): Promise<Response> {
      const request = Request.parse(message);
      const controller = new AbortController();
      jobs.set(request.requestId, controller);
      try {
        const output = await run(request, controller.signal);
        return { requestId: request.requestId, ok: true, output };
      } catch (error) {
        const wire = controller.signal.aborted
          ? ({ code: "cancelled", message: "Cancelled" } as const)
          : toWireError(error);
        if (wire.code === "internal") log.error({ command: request.command, err: error }, "command failed");
        return { requestId: request.requestId, ok: false, error: wire };
      } finally {
        jobs.delete(request.requestId);
      }
    },
    abortAll(): void {
      for (const controller of jobs.values()) controller.abort();
    },
  };
}
