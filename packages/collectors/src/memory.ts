// Allocation sampling and on-demand heap snapshots. Snapshots can hold any text the page had in memory.
import type { CDPSession } from "playwright";
import type { HeavyCollector } from "./heavy.ts";

export async function startAllocationSampling(cdp: CDPSession): Promise<HeavyCollector> {
  await cdp.send("HeapProfiler.enable");
  await cdp.send("HeapProfiler.startSampling", { samplingInterval: 32_768 });
  return {
    async stop() {
      const { profile } = await cdp.send("HeapProfiler.stopSampling");
      return { files: { "allocations.json": Buffer.from(JSON.stringify(profile)) }, partial: null };
    },
  };
}

/** Streams a snapshot to `write`. The page is paused while V8 takes it. */
export async function captureHeap(
  cdp: CDPSession,
  forceGc: boolean,
  write: (chunk: string) => Promise<void>,
): Promise<void> {
  if (forceGc) await cdp.send("HeapProfiler.collectGarbage");
  let queue: Promise<void> = Promise.resolve();
  let failure: unknown;
  const onChunk = ({ chunk }: { chunk: string }) => {
    queue = queue
      .then(() => (failure === undefined ? write(chunk) : undefined))
      .catch((error) => {
        failure = error;
      });
  };
  cdp.on("HeapProfiler.addHeapSnapshotChunk", onChunk);
  try {
    await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
    await queue;
  } finally {
    cdp.off("HeapProfiler.addHeapSnapshotChunk", onChunk);
  }
  if (failure !== undefined) throw failure;
}
