// Exclusive heavy collectors: one per recording.
import type { CDPSession } from "playwright";
import { startCoverage } from "./coverage.ts";
import { startAllocationSampling } from "./memory.ts";

export interface HeavyResult {
  /** Artifact names and contents. */
  readonly files: Readonly<Record<string, Buffer>>;
  readonly partial: string | null;
}
export interface HeavyCollector {
  stop(): Promise<HeavyResult>;
}

const TRACE_CATEGORIES = [
  "devtools.timeline",
  "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.frame",
  "toplevel",
  "blink.user_timing",
  "loading",
  "latencyInfo",
  "v8.execute",
];
const FRAME_CATEGORIES = ["cc", "benchmark"];
const MAX_TRACE_BYTES = 200 * 1024 * 1024;

async function readStream(cdp: CDPSession, handle: string) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for (;;) {
    const part = await cdp.send("IO.read", { handle, size: 1024 * 1024 });
    const chunk = Buffer.from(part.data, part.base64Encoded ? "base64" : "utf8");
    bytes += chunk.length;
    if (bytes > MAX_TRACE_BYTES) throw new Error("trace exceeds the 200 MB limit");
    chunks.push(chunk);
    if (part.eof) break;
  }
  await cdp.send("IO.close", { handle });
  return Buffer.concat(chunks);
}

/** Tracing runs on the page session: a browser-session trace has no frame tree. */
async function startTrace(cdp: CDPSession, categories: readonly string[]): Promise<HeavyCollector> {
  await cdp.send("Tracing.start", {
    transferMode: "ReturnAsStream",
    traceConfig: { includedCategories: [...categories], excludedCategories: ["*"] },
  });
  return {
    async stop() {
      const done = new Promise<{ stream?: string; dataLossOccurred: boolean }>((resolve) =>
        cdp.once("Tracing.tracingComplete", resolve),
      );
      await cdp.send("Tracing.end");
      const { stream, dataLossOccurred } = await done;
      if (!stream) throw new Error("trace finished without a stream");
      const partial = dataLossOccurred ? "trace buffer overflowed, events were lost" : null;
      return { files: { "trace.json": await readStream(cdp, stream) }, partial };
    },
  };
}

async function startCpuProfile(cdp: CDPSession): Promise<HeavyCollector> {
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  await cdp.send("Profiler.start");
  return {
    async stop() {
      const { profile } = await cdp.send("Profiler.stop");
      return { files: { "profile.cpuprofile": Buffer.from(JSON.stringify(profile)) }, partial: null };
    },
  };
}

export async function startHeavy(
  cdp: CDPSession,
  { mode, captureSource }: { readonly mode: string; readonly captureSource: boolean },
): Promise<HeavyCollector | undefined> {
  switch (mode) {
    case "trace":
      return startTrace(cdp, TRACE_CATEGORIES);
    case "rendering":
      return startTrace(cdp, [...TRACE_CATEGORIES, ...FRAME_CATEGORIES]);
    case "cpu":
      return startCpuProfile(cdp);
    case "coverage":
      return startCoverage(cdp, captureSource);
    case "memory":
      return startAllocationSampling(cdp);
    default:
      return undefined;
  }
}
