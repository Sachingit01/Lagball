// Bounded live telemetry for the running session, kept outside React state.
import type { ConsoleEntry, LagballEvent, PageMark, Sample, Vital } from "@lagball/contracts";
import { useSyncExternalStore } from "react";

export interface LiveData {
  sessionId: string | null;
  elapsedMs: number;
  requests: number;
  failedRequests: number;
  dropped: number;
  samples: Sample[];
  vitals: Map<string, Vital>;
  marks: PageMark[];
  console: ConsoleEntry[];
}

const empty = (sessionId: string | null): LiveData => ({
  sessionId,
  elapsedMs: 0,
  requests: 0,
  failedRequests: 0,
  dropped: 0,
  samples: [],
  vitals: new Map(),
  marks: [],
  console: [],
});

let data = empty(null);
let version = 0;
const listeners = new Set<() => void>();

const ring = <T>(list: T[], add: readonly T[], size: number) => {
  list.push(...add);
  if (list.length > size) list.splice(0, list.length - size);
};

export function ingestLive(event: Extract<LagballEvent, { type: "live" }>): void {
  if (event.sessionId !== data.sessionId) data = empty(event.sessionId);
  const { elapsedMs, requests, failedRequests, dropped } = event;
  Object.assign(data, { elapsedMs, requests, failedRequests, dropped });
  ring(data.samples, event.samples, 4000);
  ring(data.marks, event.marks, 500);
  ring(data.console, event.console, 300);
  for (const vital of event.vitals) data.vitals.set(vital.name, vital);
  version++;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Re-renders on new data unless paused. Collection continues while the display is paused. */
export function useLive(paused: boolean): LiveData {
  useSyncExternalStore(subscribe, () => (paused ? -1 : version));
  return data;
}
