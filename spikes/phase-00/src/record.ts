import type { Browser, CDPSession, Page } from "playwright";
import type { ProbeState } from "./page-probe.ts";
import { probeScript } from "./page-probe.ts";

export interface NetworkEvent {
  readonly kind: "request" | "redirect" | "response" | "finished" | "failed";
  readonly requestId: string;
  readonly timestamp: number; // CDP MonotonicTime, seconds
  readonly detail: Readonly<Record<string, string | number | boolean>>;
}

const TRACE_CATEGORIES = [
  "-*",
  "devtools.timeline",
  "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.frame",
  "toplevel",
  "blink.user_timing",
  "loading",
  "latencyInfo",
  "v8.execute",
];

// Headers and bodies are deliberately never stored.
function collectNetwork(cdp: CDPSession, events: NetworkEvent[]): void {
  const push = (kind: NetworkEvent["kind"], requestId: string, timestamp: number, detail: NetworkEvent["detail"]) =>
    events.push({ kind, requestId, timestamp, detail });
  cdp.on("Network.requestWillBeSent", (e) => {
    if (e.redirectResponse) push("redirect", e.requestId, e.timestamp, { status: e.redirectResponse.status });
    push("request", e.requestId, e.timestamp, { url: e.request.url, method: e.request.method, wallTime: e.wallTime });
  });
  cdp.on("Network.responseReceived", (e) =>
    push("response", e.requestId, e.timestamp, { status: e.response.status, type: e.type, protocol: e.response.protocol ?? "" }),
  );
  cdp.on("Network.loadingFinished", (e) => push("finished", e.requestId, e.timestamp, { encodedDataLength: e.encodedDataLength }));
  cdp.on("Network.loadingFailed", (e) => push("failed", e.requestId, e.timestamp, { errorText: e.errorText, canceled: e.canceled ?? false }));
}

// Relates Node, CDP and page clocks. Uncertainty is half the round trip of each read.
async function clockAnchor(cdp: CDPSession, page: Page) {
  const timed = async <T>(read: () => Promise<T>) => {
    const before = process.hrtime.bigint();
    const value = await read();
    const after = process.hrtime.bigint();
    return { value, nodeMonotonicSec: Number((before + after) / 2n) / 1e9, uncertaintySec: Number(after - before) / 2e9 };
  };
  const cdpClock = await timed(() => cdp.send("Performance.getMetrics"));
  const pageClock = await timed(() => page.evaluate(() => ({ timeOrigin: performance.timeOrigin, now: performance.now() })));
  const timestamp = cdpClock.value.metrics.find((m) => m.name === "Timestamp")?.value;
  if (timestamp === undefined) throw new Error("Performance.getMetrics returned no Timestamp");
  return {
    cdp: { ...cdpClock, value: timestamp },
    page: pageClock,
    cdpMetrics: cdpClock.value.metrics,
  };
}

async function readStream(cdp: CDPSession, handle: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for (;;) {
    const part = await cdp.send("IO.read", { handle });
    chunks.push(Buffer.from(part.data, part.base64Encoded ? "base64" : "utf8"));
    if (part.eof) break;
  }
  await cdp.send("IO.close", { handle });
  return Buffer.concat(chunks);
}

// Must run on the page session: a browser-session trace carries no frame tree, and the DevTools trace engine rejects it.
async function startTrace(cdp: CDPSession) {
  await cdp.send("Tracing.start", {
    transferMode: "ReturnAsStream",
    traceConfig: { includedCategories: TRACE_CATEGORIES.filter((c) => c !== "-*"), excludedCategories: ["*"] },
  });
  return async () => {
    const done = new Promise<{ stream?: string; dataLossOccurred: boolean }>((resolve) => cdp.once("Tracing.tracingComplete", resolve));
    await cdp.send("Tracing.end");
    const { stream, dataLossOccurred } = await done;
    if (!stream) throw new Error("trace finished without a stream");
    return { data: await readStream(cdp, stream), dataLossOccurred };
  };
}

async function exercise(page: Page, url: string): Promise<string[]> {
  await page.goto(url, { waitUntil: "load" });
  await page.waitForTimeout(900); // lets the fixture's scheduled long task and late banner happen
  const vitalsBeforeInteraction = await page.evaluate(() => Object.keys((window as unknown as { __lagball: ProbeState }).__lagball.vitals));
  await page.click("#work");
  // web-vitals reports INP from an idle callback, noticeably after the event entry itself.
  await page.waitForFunction(() => "INP" in (window as unknown as { __lagball: ProbeState }).__lagball.vitals, undefined, { timeout: 10_000 });
  return vitalsBeforeInteraction;
}

export async function recordPage(browser: Browser, url: string, mode: "trace" | "cpu") {
  const context = await browser.newContext();
  try {
    await context.addInitScript({ content: probeScript });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const network: NetworkEvent[] = [];
    collectNetwork(cdp, network);
    await cdp.send("Network.enable");
    await cdp.send("Performance.enable");

    // Heavy collectors run in separate passes so they do not perturb each other.
    let stopTrace: Awaited<ReturnType<typeof startTrace>> | undefined;
    if (mode === "trace") stopTrace = await startTrace(cdp);
    else {
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
      await cdp.send("Profiler.start");
    }

    const vitalsBeforeInteraction = await exercise(page, url);

    const cpuProfile = mode === "cpu" ? (await cdp.send("Profiler.stop")).profile : undefined;
    const trace = await stopTrace?.();
    const probe = await page.evaluate(() => (window as unknown as { __lagball: ProbeState }).__lagball);
    const clocks = await clockAnchor(cdp, page);
    return { network, probe, vitalsBeforeInteraction, clocks, trace, cpuProfile };
  } finally {
    await context.close();
  }
}
