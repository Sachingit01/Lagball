// The newest picture of the page in the debug browser, kept outside React state because it changes many times a second.
import type { PageFrame } from "@lagball/contracts";

let newest: PageFrame | null = null;
const listeners = new Set<(frame: PageFrame) => void>();

export function ingestFrame(frame: PageFrame): void {
  newest = frame;
  for (const listener of listeners) listener(frame);
}
/** A picture of a closed browser must not show up in the next one. */
export function forgetFrame(): void {
  newest = null;
}
export function onFrame(listener: (frame: PageFrame) => void): () => void {
  listeners.add(listener);
  if (newest) listener(newest);
  return () => listeners.delete(listener);
}
