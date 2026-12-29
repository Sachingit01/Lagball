// Lighthouse runs in its own browser so Lagball collectors never change audit conditions.
import lighthouse from "lighthouse";
import puppeteer from "puppeteer-core";
import { assertSafeLaunch, descendants, launchSafety, survivors } from "./procs.ts";

export async function runAudit(url: string) {
  const browser = await puppeteer.launch({ channel: "chrome", pipe: true, headless: true });
  const procs = descendants();
  let report: string;
  try {
    assertSafeLaunch(launchSafety(procs));
    const result = await lighthouse(url, { output: "json", logLevel: "error" }, undefined, await browser.newPage());
    if (!result || typeof result.report !== "string") throw new Error("Lighthouse returned no JSON report");
    report = result.report;
  } finally {
    await browser.close();
  }
  return { report, safety: launchSafety(procs), leftover: await survivors(procs) };
}
