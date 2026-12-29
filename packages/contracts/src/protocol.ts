// Messages between renderer, main and engine.
import { z } from "zod";
import { DebugEntry, DebugState, PageFrame } from "./debug.ts";
import { Id, Session } from "./entities.ts";
import { ERROR_CODES } from "./errors.ts";
import { ConsoleEntry, PageMark, Sample, Vital } from "./telemetry.ts";

export const Request = z.strictObject({ requestId: Id, command: z.string().max(80), input: z.unknown() });
export type Request = z.infer<typeof Request>;

export const WireError = z.object({ code: z.enum(ERROR_CODES), message: z.string() });
export type WireError = z.infer<typeof WireError>;

export type Response =
  | { readonly requestId: string; readonly ok: true; readonly output: unknown }
  | { readonly requestId: string; readonly ok: false; readonly error: WireError };

export const LagballEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("session.changed"), session: Session }),
  /** The engine process died; in-flight sessions are marked failed when it restarts. */
  z.object({ type: z.literal("engine.exited") }),
  z.object({
    type: z.literal("live"),
    sessionId: Id,
    elapsedMs: z.number(),
    requests: z.number(),
    failedRequests: z.number(),
    dropped: z.number(),
    samples: z.array(Sample),
    vitals: z.array(Vital),
    marks: z.array(PageMark),
    console: z.array(ConsoleEntry),
  }),
  /** The debug browser changed. A null state means that it was closed. */
  z.object({
    type: z.literal("debug"),
    state: DebugState.nullable(),
    entries: z.array(DebugEntry),
    dropped: z.number(),
  }),
  /** How the page in the debug browser looks now. */
  PageFrame.extend({ type: z.literal("frame") }),
]);
export type LagballEvent = z.infer<typeof LagballEvent>;
