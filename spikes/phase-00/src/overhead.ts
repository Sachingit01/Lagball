// Paired fixture loads with and without lightweight instrumentation (Network + web-vitals + observers).
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser } from "playwright";
import { environment } from "./env.ts";
import { startFixture } from "./fixture.ts";
import { probeScript } from "./page-probe.ts";

const PAIRS = 15;

async function load(browser: Browser, url: string, instrumented: boolean) {
  const context = await browser.newContext();
  try {
    if (instrumented) await context.addInitScript({ content: probeScript });
    const page = await context.newPage();
    if (instrumented) {
      const cdp = await context.newCDPSession(page);
      cdp.on("Network.requestWillBeSent", () => {});
      cdp.on("Network.loadingFinished", () => {});
      await cdp.send("Network.enable");
    }
    await page.goto(url, { waitUntil: "load" });
    return await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
      return { domContentLoadedMs: nav.domContentLoadedEventEnd, loadMs: nav.loadEventEnd };
    });
  } finally {
    await context.close();
  }
}

function stats(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  const q = (p: number) => {
    const i = (s.length - 1) * p;
    const low = s[Math.floor(i)] ?? NaN;
    return low + ((s[Math.ceil(i)] ?? NaN) - low) * (i % 1);
  };
  return { median: q(0.5), p25: q(0.25), p75: q(0.75), min: q(0), max: q(1) };
}

const fixture = await startFixture();
const browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true, headless: true });
try {
  const runs: { instrumented: boolean; domContentLoadedMs: number; loadMs: number }[] = [];
  await load(browser, fixture.url, false); // warm-up, discarded
  for (let i = 0; i < PAIRS; i++) {
    for (const instrumented of i % 2 ? [true, false] : [false, true]) {
      runs.push({ instrumented, ...(await load(browser, fixture.url, instrumented)) });
    }
  }
  const summarize = (key: "domContentLoadedMs" | "loadMs") => {
    const pick = (flag: boolean) => runs.filter((r) => r.instrumented === flag).map((r) => r[key]);
    const bare = stats(pick(false));
    const instrumented = stats(pick(true));
    return { bare, instrumented, medianDeltaMs: instrumented.median - bare.median, medianDeltaPercent: ((instrumented.median - bare.median) / bare.median) * 100 };
  };
  const result = {
    environment: environment(browser.version(), true),
    method: `${PAIRS} paired runs, alternating order, fresh context each, one discarded warm-up; fixture loadEventEnd is dominated by a fixed 300 ms image delay`,
    domContentLoaded: summarize("domContentLoadedMs"),
    load: summarize("loadMs"),
    runs,
  };
  const dir = join(import.meta.dirname, "..", "artifacts");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `overhead-${new Date().toISOString().replaceAll(":", "-")}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ ...result, runs: undefined }, null, 2));
} finally {
  await browser.close();
  await fixture.close();
}
