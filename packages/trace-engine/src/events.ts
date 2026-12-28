import { PulseError } from "@pulse/contracts";

export interface RawEvent {
  readonly ph?: unknown;
  readonly name?: unknown;
  readonly pid?: unknown;
  readonly tid?: unknown;
  readonly ts?: unknown;
  readonly dur?: unknown;
  readonly args?: { readonly name?: unknown; readonly data?: { readonly type?: unknown } };
}

export function traceEvents(json: string): RawEvent[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (cause) {
    throw new PulseError("storage", "Trace file is not valid JSON (truncated?)", { cause });
  }
  const events = Array.isArray(parsed) ? parsed : (parsed as { traceEvents?: unknown } | null)?.traceEvents;
  if (!Array.isArray(events)) throw new PulseError("storage", "Trace file has no traceEvents");
  return events as RawEvent[];
}
