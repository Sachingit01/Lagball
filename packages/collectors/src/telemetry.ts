// Page probe plus CDP performance counters (Phase 04). Buffers are bounded; losses are counted.
import {
  type ConsoleEntry,
  emptyTelemetry,
  PageMark,
  redactText,
  redactUrl,
  type Sample,
  type Telemetry,
  type Vital,
  VitalName,
} from "@lagball/contracts";
import type { BrowserContext, CDPSession, Page } from "playwright";
import { z } from "zod";
import { monotonicSeconds } from "./clock.ts";
import { probeScript } from "./probe.ts";

/** Chrome rounds performance.now() to this step in pages that are not cross-origin isolated. */
const PAGE_CLOCK_STEP_US = 100;
const LIMITS = { samples: 50_000, marks: 10_000, console: 2_000 };

// The page can call the binding itself, so every batch is untrusted input.
const time = z.number().finite();
const Item = z.union([
  z.object({
    kind: z.literal("vital"),
    name: VitalName,
    value: z.number().nonnegative(),
    rating: z.enum(["good", "needs-improvement", "poor"]),
    at: time,
    attribution: z.record(z.string(), z.union([z.string().max(300), z.number()])),
  }),
  z.object({
    kind: z.enum(["longtask", "layout-shift", "navigation", "dom-content-loaded", "load"]),
    at: time,
    duration: z.number().nonnegative(),
    value: z.number().optional(),
    hadRecentInput: z.boolean().optional(),
    detail: z.string().max(1000).optional(),
    moved: PageMark.shape.moved,
    viewport: PageMark.shape.viewport,
  }),
  z.object({ kind: z.literal("cadence"), at: time, fps: z.number().nonnegative().max(1000) }),
  z.object({ kind: z.literal("unsupported"), types: z.array(z.string().max(60)).max(20) }),
]);
const Batch = z.object({ doc: z.string().max(100), dropped: z.number(), items: z.array(Item).max(2000) });

export interface LiveBatch {
  readonly samples: Sample[];
  readonly vitals: Vital[];
  readonly marks: PageMark[];
  readonly console: ConsoleEntry[];
}
const emptyLive = (): LiveBatch => ({ samples: [], vitals: [], marks: [], console: [] });

export async function createTelemetryCollector(context: BrowserContext, page: Page, cdp: CDPSession, cadence: boolean) {
  const data: Telemetry = emptyTelemetry();
  const vitals = new Map<string, Vital>();
  const offsets = new Map<string, Promise<number>>();
  let live = emptyLive();
  let start: number | undefined;
  let last: { seconds: number; task: number } | undefined;
  let queue: Promise<void> = Promise.resolve();
  let timer: NodeJS.Timeout | undefined;

  const toUs = (seconds: number) => Math.round((seconds - (start ?? seconds)) * 1e6);

  function keep<K extends "samples" | "marks" | "console">(key: K, item: Telemetry[K][number]): void {
    const list = data[key] as Telemetry[K][number][];
    if (list.length >= LIMITS[key]) {
      data.dropped++;
      return;
    }
    list.push(item);
    (live[key] as Telemetry[K][number][]).push(item);
  }

  /** Monotonic seconds at performance.now() = 0 for the current document. Read, not measured, so a busy page is no problem. */
  async function anchor(): Promise<number> {
    const navigationStart = (await monotonicSeconds(cdp)).values.get("NavigationStart");
    if (!navigationStart) throw new Error("Performance.getMetrics returned no NavigationStart");
    data.clockUncertaintyUs = PAGE_CLOCK_STEP_US;
    return navigationStart;
  }

  async function ingest(raw: unknown): Promise<void> {
    if (start === undefined) return;
    const parsed = Batch.safeParse(raw);
    if (!parsed.success) {
      data.dropped++;
      return;
    }
    const { doc, items, dropped } = parsed.data;
    let offset = offsets.get(doc);
    if (!offset && offsets.size >= 200) {
      data.dropped += items.length;
      return;
    }
    if (!offset) {
      offset = anchor();
      offsets.set(doc, offset);
    }
    // A document that is already gone cannot be anchored; its events are counted as lost.
    const base = await offset.catch(() => undefined);
    if (base === undefined) {
      data.dropped += items.length;
      return;
    }
    data.dropped += dropped;
    for (const item of items) {
      if (item.kind === "unsupported") {
        data.unsupported = [...new Set([...data.unsupported, ...item.types])];
        continue;
      }
      const t = toUs(base + item.at / 1000);
      if (item.kind === "vital") {
        const vital: Vital = {
          name: item.name,
          value: item.value,
          rating: item.rating,
          t,
          quality: "provisional",
          // Attribution carries resource URLs and selectors from the target.
          attribution: Object.fromEntries(
            Object.entries(item.attribution).map(([k, v]) => [
              k,
              typeof v !== "string" ? v : /^(https?|data):/.test(v) ? redactUrl(v) : redactText(v),
            ]),
          ),
        };
        vitals.set(vital.name, vital);
        live.vitals.push(vital);
      } else if (item.kind === "cadence") keep("samples", { t, name: "raf-cadence", value: item.fps });
      else {
        const { at: _, duration, kind, ...rest } = item;
        keep("marks", { t, kind, durationUs: Math.round(duration * 1000), ...rest });
      }
    }
  }

  async function sample(): Promise<void> {
    const clock = await monotonicSeconds(cdp);
    const t = toUs(clock.seconds);
    const heap = clock.values.get("JSHeapUsedSize");
    const nodes = clock.values.get("Nodes");
    const task = clock.values.get("TaskDuration");
    if (heap !== undefined) keep("samples", { t, name: "js-heap-used", value: heap });
    if (nodes !== undefined) keep("samples", { t, name: "dom-nodes", value: nodes });
    if (task !== undefined) {
      // TaskDuration resets when the renderer process changes; skip that interval.
      if (last && task >= last.task && clock.seconds > last.seconds) {
        keep("samples", {
          t,
          name: "task-occupancy",
          value: Math.min(1, (task - last.task) / (clock.seconds - last.seconds)),
        });
      }
      last = { seconds: clock.seconds, task };
    }
  }

  const snapshot = (): Telemetry => ({ ...data, vitals: [...vitals.values()] });

  await context.exposeBinding("__lagballEmit", (_source, batch: unknown) => {
    queue = queue.then(() => ingest(batch));
    return queue;
  });
  await context.addInitScript({ content: probeScript(cadence) });

  const log = (level: string, text: string) => {
    if (start === undefined) return;
    monotonicSeconds(cdp).then(
      (clock) => keep("console", { t: toUs(clock.seconds), level, text: redactText(text) }),
      () => data.dropped++, // the target closed while the message was in flight
    );
  };
  page.on("console", (message) => log(message.type(), message.text()));
  page.on("pageerror", (error) => log("exception", error.message));

  return {
    begin(startSeconds: number): void {
      start = startSeconds;
      let busy = false;
      timer = setInterval(() => {
        if (busy) return;
        busy = true;
        sample()
          .catch(() => data.dropped++) // target gone; the recorder notices through `gone`
          .finally(() => {
            busy = false;
          });
      }, 500);
    },
    /** New items since the previous call. */
    drain(): LiveBatch {
      const out = live;
      live = emptyLive();
      return out;
    },
    /** Asks the page for buffered entries. Not possible once the page is gone. */
    async flush(): Promise<void> {
      await page.evaluate(() => (window as { __lagballFlush?: () => Promise<void> }).__lagballFlush?.());
      await queue;
    },
    /** Everything collected so far. */
    snapshot,
    stop(): Telemetry {
      clearInterval(timer);
      return snapshot();
    },
  };
}
