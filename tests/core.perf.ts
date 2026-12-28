// Trace processing and monitoring overhead on this machine.
import { cpus, totalmem } from "node:os";
import { type Browser, chromium } from "playwright";
import { expect, test } from "vitest";
import { startFixture } from "../fixtures/site.ts";
import { stressHeap, stressTrace } from "../fixtures/stress.ts";
import {
  createNetworkCollector,
  createTelemetryCollector,
  monotonicSeconds,
} from "../packages/collectors/src/index.ts";
import { heapView, indexHeap, indexTrace, queryTrace } from "../packages/trace-engine/src/index.ts";

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] as number;
const report = (name: string, data: object) => process.stdout.write(`BENCH ${name} ${JSON.stringify(data)}\n`);

test("500k-event, roughly 100 MB trace", () => {
  report("host", {
    cpu: cpus()[0]?.model,
    threads: cpus().length,
    gib: Math.round(totalmem() / 2 ** 30),
    node: process.version,
  });
  const json = stressTrace(500_000);
  const parse: number[] = [];
  let index = indexTrace(json, 0);
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    index = indexTrace(json, 0);
    parse.push(performance.now() - start);
  }
  const query = (from: number, to: number) => {
    const times: number[] = [];
    let slices = 0;
    for (let i = 0; i < 9; i++) {
      const start = performance.now();
      slices = queryTrace(index, from, to, (to - from) / 1500).slices.length;
      times.push(performance.now() - start);
    }
    return { medianMs: median(times), slices };
  };
  report("trace", {
    megabytes: Math.round(json.length / 1e6),
    events: index.slices.length,
    parseMedianMs: Math.round(median(parse)),
    peakRssMb: Math.round(process.resourceUsage().maxRSS / 1024),
    fullRangeQuery: query(0, index.endMs),
    oneSecondQuery: query(1000, 2000),
  });
  expect(index.slices.length).toBe(500_000);
});

test("heap snapshot with one million objects", () => {
  const json = stressHeap(1_000_000);
  const times: number[] = [];
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    const view = heapView(indexHeap(json), "stress", json.length);
    times.push(performance.now() - start);
    expect(view.totalBytes).toBe(999_999 * 32);
  }
  report("heap", { megabytes: Math.round(json.length / 1e6), medianMs: Math.round(median(times)) });
});

test("browser startup", async () => {
  const times: number[] = [];
  for (let i = 0; i < 7; i++) {
    const start = performance.now();
    const browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true, headless: true });
    await (await browser.newPage()).goto("about:blank");
    times.push(performance.now() - start);
    await browser.close();
  }
  report("browser startup", { medianMs: Math.round(median(times)), maxMs: Math.round(Math.max(...times)) });
});

// Same CPU-bound work with and without lightweight collectors attached.
async function load(browser: Browser, url: string, instrumented: boolean): Promise<number> {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    if (instrumented) {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Performance.enable");
      const telemetry = await createTelemetryCollector(context, page, cdp, true);
      const network = createNetworkCollector(cdp);
      await cdp.send("Network.enable");
      network.begin();
      telemetry.begin((await monotonicSeconds(cdp)).seconds);
    }
    await page.goto(url, { waitUntil: "load" });
    await page.waitForTimeout(700); // past the fixture's scheduled work
    return await page.evaluate(() => {
      const start = performance.now();
      for (let round = 0; round < 40; round++) {
        const list = Array.from({ length: 20_000 }, (_, i) => ({ i, key: String((i * 7919) % 20_000) }));
        list.sort((a, b) => a.key.localeCompare(b.key));
      }
      return performance.now() - start;
    });
  } finally {
    await context.close();
  }
}

test("lightweight monitoring overhead on CPU-bound work", async () => {
  const fixture = await startFixture();
  const browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true, headless: true });
  try {
    await load(browser, fixture.url, false); // warm-up
    const bare: number[] = [];
    const instrumented: number[] = [];
    for (let i = 0; i < 15; i++) {
      for (const on of i % 2 ? [true, false] : [false, true])
        (on ? instrumented : bare).push(await load(browser, fixture.url, on));
    }
    report("overhead", {
      browser: browser.version(),
      pairs: 15,
      bareMedianMs: median(bare),
      instrumentedMedianMs: median(instrumented),
      medianDeltaPercent: ((median(instrumented) - median(bare)) / median(bare)) * 100,
      bareRange: [Math.min(...bare), Math.max(...bare)],
      instrumentedRange: [Math.min(...instrumented), Math.max(...instrumented)],
    });
  } finally {
    await browser.close();
    await fixture.close();
  }
});
