// Opt-in page images, bounded in number and size. Taken only when the page's pixels change.
import type { Screenshot } from "@pulse/contracts";
import type { CDPSession } from "playwright";

const MAX_IMAGES = 300;
const MIN_GAP_MS = 200;

export async function startScreencast(cdp: CDPSession, startSeconds: number) {
  const kept: Screenshot[] = [];
  let pending: Screenshot | undefined;
  let missed = 0;
  const keep = (image: Screenshot) => {
    if (kept.length < MAX_IMAGES) kept.push(image);
    else missed++;
  };
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    // Without the acknowledgement Chrome sends no further image. It fails only once the page is gone.
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    const { monotonicTimestamp } = metadata as { monotonicTimestamp?: number };
    if (monotonicTimestamp === undefined) return;
    const image = {
      atMs: (monotonicTimestamp - startSeconds) * 1000,
      width: metadata.deviceWidth,
      height: metadata.deviceHeight,
      jpegBase64: data,
    };
    // The viewport is fixed, so an image of another size shows the window before the device was applied.
    if (pending && (pending.width !== image.width || pending.height !== image.height)) pending = undefined;
    // The newest image is held back, so the resting state after a burst is kept even inside the minimum gap.
    const sinceKept = pending ? pending.atMs - (kept.at(-1)?.atMs ?? Number.NEGATIVE_INFINITY) : 0;
    if (pending && (sinceKept >= MIN_GAP_MS || image.atMs - pending.atMs >= MIN_GAP_MS)) keep(pending);
    pending = image;
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 60, maxWidth: 1000, maxHeight: 1000 });
  return {
    async stop(): Promise<{ images: Screenshot[]; missed: number }> {
      await cdp.send("Page.stopScreencast");
      if (pending) keep(pending);
      return { images: kept, missed };
    },
  };
}
