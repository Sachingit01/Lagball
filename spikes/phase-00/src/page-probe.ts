// Injected before navigation: web-vitals attribution build plus raw PerformanceObservers.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const iife = join(dirname(require.resolve("web-vitals")), "web-vitals.attribution.iife.js");

export const OBSERVED_TYPES = ["longtask", "layout-shift", "largest-contentful-paint", "event"] as const;

export const probeScript = `${readFileSync(iife, "utf8")}
;(() => {
  const state = { vitals: {}, entries: [], unsupported: [] };
  window.__lagball = state;
  const record = (m) => { state.vitals[m.name] = { value: m.value, rating: m.rating, attribution: m.attribution }; };
  for (const on of ["onTTFB", "onFCP", "onLCP", "onCLS", "onINP"]) webVitals[on](record, { reportAllChanges: true });
  for (const type of ${JSON.stringify(OBSERVED_TYPES)}) {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) { state.unsupported.push(type); continue; }
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) state.entries.push({ type, name: e.name, start: e.startTime, duration: e.duration, value: e.value, hadRecentInput: e.hadRecentInput });
    }).observe({ type, buffered: true, ...(type === "event" ? { durationThreshold: 16 } : {}) });
  }
})();`;

export interface ProbeState {
  vitals: Record<string, { value: number; rating: string; attribution: unknown }>;
  entries: { type: string; name: string; start: number; duration: number; value?: number; hadRecentInput?: boolean }[];
  unsupported: string[];
}
