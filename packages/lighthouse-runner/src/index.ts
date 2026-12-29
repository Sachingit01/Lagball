// Lighthouse and axe run in their own browser so Lagball collectors never change audit conditions.
import {
  type AuditSummary,
  type AuditThrottling,
  LagballError,
  type Opportunity,
  redactText,
  redactUrl,
} from "@lagball/contracts";
import axeSource from "axe-core/axe.min.js?raw";
import puppeteer from "puppeteer-core";

export { type AuditDetails, auditDetails } from "./details.ts";

export interface AuditRequest {
  readonly url: string;
  readonly formFactor: "mobile" | "desktop";
  readonly throttling?: AuditThrottling | undefined;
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
  metricSavings?: Record<string, number>;
  /** Its shape depends on the audit, so every field is checked before use. */
  details?: { overallSavingsMs?: unknown; overallSavingsBytes?: unknown; items?: unknown };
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
  violations: {
    id: string;
    impact: string | null;
    help: string;
    helpUrl: string;
    nodes: { target: unknown[]; html?: string; failureSummary?: string }[];
  }[];
  incomplete: unknown[];
  passes: unknown[];
}

const MAX_ITEMS = 50;
const numberOf = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** The resource, element or piece of work that a row is about. Rows of other kinds are left to the raw report. */
function subjectOf(row: Record<string, unknown>): string {
  const node = row.node as { selector?: unknown; snippet?: unknown } | undefined;
  const found = [row.url, node?.selector, node?.snippet, row.groupLabel, row.description, row.statistic].find(
    (value) => typeof value === "string" && value !== "",
  );
  const text = String(found ?? "");
  return (URL.canParse(text) ? redactUrl(text) : redactText(text)).slice(0, 500);
}

function opportunityOf({ metricSavings = {}, details }: LhrAudit): Opportunity {
  // A few audits use an object here instead of a list.
  const rows = (Array.isArray(details?.items) ? details.items : []) as Record<string, unknown>[];
  return {
    savingsMs: numberOf(details?.overallSavingsMs),
    savingsBytes: numberOf(details?.overallSavingsBytes),
    metrics: Object.fromEntries(Object.entries(metricSavings).filter(([, value]) => value > 0)),
    items: rows
      .slice(0, MAX_ITEMS)
      .map((row) => ({
        what: subjectOf(row),
        wastedMs: numberOf(row.wastedMs),
        wastedBytes: numberOf(row.wastedBytes),
      }))
      .filter((item) => item.what !== ""),
  };
}

/** What Lighthouse is told to use instead of its own values. */
export function throttlingFlags({ method, custom }: AuditThrottling) {
  if (!custom || method === "provided") return { throttlingMethod: method };
  const { latencyMs, downloadKbps, uploadKbps, cpuSlowdown } = custom;
  return {
    throttlingMethod: method,
    throttling: {
      // The model reads the first two, and Chrome's own throttling reads the next three.
      rttMs: latencyMs,
      throughputKbps: downloadKbps,
      requestLatencyMs: latencyMs,
      downloadThroughputKbps: downloadKbps,
      uploadThroughputKbps: uploadKbps,
      cpuSlowdownMultiplier: cpuSlowdown,
    },
  };
}

export function summarize(lhr: Lhr): Omit<AuditSummary, "axe" | "axeError" | "throttlingValues"> {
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
          opportunity: opportunityOf(audit),
        };
      }),
    ),
  };
}

export async function runAudit({
  url,
  formFactor,
  throttling,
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
      throw new LagballError("browser", `Could not launch Chrome: ${error.message.split("\n")[0]}`);
    });
  const abort = () => void browser.close();
  signal.addEventListener("abort", abort, { once: true });
  try {
    const { default: lighthouse, desktopConfig } = await import("lighthouse");
    const page = await browser.newPage();
    const config = formFactor === "desktop" ? desktopConfig : undefined;
    const flags = { output: "json", logLevel: "error", ...(throttling && throttlingFlags(throttling)) } as const;
    const result = await lighthouse(url, flags, config, page);
    if (!result || typeof result.report !== "string")
      throw new LagballError("browser", "Lighthouse returned no report");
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
          reasons: v.nodes
            .slice(0, 50)
            .map(({ html = "", failureSummary = "" }) => redactText(`${html.slice(0, 300)} ${failureSummary}`.trim())),
        })),
        incomplete: found.incomplete.length,
        passes: found.passes.length,
      };
    } catch (error) {
      axeError = (error as Error).message.split("\n")[0] ?? "axe failed";
    }
    signal.throwIfAborted();
    const custom = throttling?.method === "provided" ? null : throttling?.custom;
    const throttlingValues =
      custom &&
      `${custom.latencyMs} ms, ${custom.downloadKbps}/${custom.uploadKbps} kbps, CPU ${custom.cpuSlowdown}x slower`;
    return {
      raw,
      summary: {
        ...summary,
        ...(throttlingValues && { throttlingValues }),
        axe,
        axeError,
        browser: (await browser.version()).replace("Headless", ""),
      },
    };
  } finally {
    signal.removeEventListener("abort", abort);
    await browser.close();
  }
}
