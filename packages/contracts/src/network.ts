// Normalized request model (Phase 05). Times are milliseconds from recording start.
import { z } from "zod";

/** null means the browser did not report the phase (for example a reused connection). */
export const Phases = z.object({
  queued: z.number().nullable(),
  dns: z.number().nullable(),
  connect: z.number().nullable(),
  tls: z.number().nullable(),
  send: z.number().nullable(),
  wait: z.number().nullable(),
  receive: z.number().nullable(),
});
export type Phases = z.infer<typeof Phases>;

export const NetworkRequest = z.object({
  id: z.string(),
  requestId: z.string(),
  hop: z.number(),
  url: z.string(),
  method: z.string(),
  type: z.string(),
  status: z.number().nullable(),
  protocol: z.string().nullable(),
  mimeType: z.string().nullable(),
  priority: z.string().nullable(),
  initiator: z.object({ type: z.string(), url: z.string().nullable(), line: z.number().nullable() }),
  frameId: z.string().nullable(),
  startMs: z.number(),
  endMs: z.number().nullable(),
  state: z.enum(["finished", "failed", "pending", "redirected"]),
  errorText: z.string().nullable(),
  cache: z.enum(["memory", "disk", "service-worker", "revalidated"]).nullable(),
  /** Bytes on the wire including headers. */
  encodedBytes: z.number().nullable(),
  /** Body bytes after content decoding. */
  decodedBytes: z.number().nullable(),
  connectionReused: z.boolean().nullable(),
  phases: Phases.nullable(),
  requestHeaders: z.record(z.string(), z.string()),
  responseHeaders: z.record(z.string(), z.string()),
});
export type NetworkRequest = z.infer<typeof NetworkRequest>;
