// Lighthouse and axe run in their own browser so PULSE collectors never change audit conditions.
import { type AuditSummary, PulseError, redactUrl } from "@pulse/contracts";
import axeSource from "axe-core/axe.min.js?raw";
import puppeteer from "puppeteer-core";

export interface AuditRequest {
  readonly url: string;
  readonly formFactor: "mobile" | "desktop";
  readonly signal: AbortSignal;
}

interface LhrAudit {
  id: string;
  title: string;
  description: string;
  score: number | null;
  scoreDisplayMode: string;
  displayValue?: string;
  numericValue?: number;
}
interface Lhr {
  lighthouseVersion: string;
  finalDisplayedUrl: string;
  runWarnings: string[];
  runtimeError?: { message: string };
  configSettings: { formFactor: string; throttlingMethod: string };
  categories: Record<string, { id: string; title: string; score: number | null; auditRefs: { id: string }[] }>;
  audits: Record<string, LhrAudit>;
}
interface AxeResult {
  testEngine: { version: string };
  violations: { id: string; impact: string | null; help: string; helpUrl: string; nodes: { target: unknown[] }[] }[];
  incomplete: unknown[];
  passes: unknown[];
}

export function summarize(lhr: Lhr): Omit<AuditSummary, "axe" | "axeError"> {
  return {
    lighthouseVersion: lhr.lighthouseVersion,
    url: redactUrl(lhr.finalDisplayedUrl),
    formFactor: lhr.configSettings.formFactor,
    throttlingMethod: lhr.configSettings.throttlingMethod,
    warnings: lhr.runWarnings,
    runtimeError: lhr.runtimeError?.message ?? null,
    categories: Object.values(lhr.categories).map(({ id, title, score }) => ({ id, title, score })),
    audits: Object.values(lhr.categories).flatMap((category) =>
      category.auditRefs.flatMap(({ id }) => {
        const audit = lhr.audits[id];
        if (!audit) return [];
        return {
          id,
          category: category.id,
          title: audit.title,
          score: audit.score,
          mode: audit.scoreDisplayMode,
          displayValue: audit.displayValue ?? "",
          description: audit.description.slice(0, 600),
          numericValue: audit.numericValue ?? null,
        };
      }),
    ),
  };
}

export async function runAudit({
  url,
  formFactor,
  signal,
}: AuditRequest): Promise<{ raw: string; summary: AuditSummary }> {
  signal.throwIfAborted();
  // pipe: no debugging port is opened.
  const browser = await puppeteer
    .launch({
      channel: "chrome",
      pipe: true,
      headless: true,
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
    })
    .catch((error: Error) => {
      throw new PulseError("browser", `Could not launch Chrome: ${error.message.split("\n")[0]}`);
    });
  const abort = () => void browser.close();
  signal.addEventListener("abort", abort, { once: true });
  try {
    const { default: lighthouse, desktopConfig } = await import("lighthouse");
    const page = await browser.newPage();
    const config = formFactor === "desktop" ? desktopConfig : undefined;
    const result = await lighthouse(url, { output: "json", logLevel: "error" }, config, page);
    if (!result || typeof result.report !== "string") throw new PulseError("browser", "Lighthouse returned no report");
    const raw = result.report;
    const summary = summarize(JSON.parse(raw) as Lhr);
    signal.throwIfAborted();

    let axe: AuditSummary["axe"] = null;
    let axeError: string | null = null;
    try {
      const target = await browser.newPage();
      await target.setViewport(
        formFactor === "desktop"
          ? { width: 1350, height: 940 }
          : { width: 412, height: 823, isMobile: true, hasTouch: true },
      );
      await target.goto(url, { waitUntil: "load", timeout: 45_000 });
      // evaluate() is not subject to the page's Content-Security-Policy.
      await target.evaluate(axeSource);
      const found = (await target.evaluate(
        "axe.run(document, { resultTypes: ['violations', 'incomplete', 'passes'] })",
      )) as AxeResult;
      axe = {
        version: found.testEngine.version,
        violations: found.violations.map((v) => ({
          id: v.id,
          impact: v.impact ?? "unknown",
          help: v.help,
          helpUrl: v.helpUrl,
          nodes: v.nodes.slice(0, 50).map((node) => node.target.join(" ")),
        })),
        incomplete: found.incomplete.length,
        passes: found.passes.length,
      };
    } catch (error) {
      axeError = (error as Error).message.split("\n")[0] ?? "axe failed";
    }
    signal.throwIfAborted();
    return { raw, summary: { ...summary, axe, axeError, browser: (await browser.version()).replace("Headless", "") } };
  } finally {
    signal.removeEventListener("abort", abort);
    await browser.close();
  }
}
