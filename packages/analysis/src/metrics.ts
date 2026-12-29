// Turns one session's evidence into named metrics, and describes the conditions it ran under.
import {
  type AuditSummary,
  type CaptureConfig,
  type CoverageView,
  type JourneyResult,
  type Manifest,
  MEASURE_PREFIX,
  type Metric,
  metricDefinition,
  type NetworkRequest,
  type RenderingView,
  type Telemetry,
} from "@lagball/contracts";
import { isFirstParty } from "./parties.ts";
import { median } from "./stats.ts";

export interface MetricSource {
  readonly telemetry: Telemetry | null;
  /** Null for audits, so that zero requests is a measured value for recordings only. */
  readonly requests: readonly NetworkRequest[] | null;
  readonly audit: AuditSummary | null;
  readonly rendering: RenderingView | null;
  readonly coverage: CoverageView | null;
  readonly journey: JourneyResult | null;
  readonly firstParty: readonly string[];
  readonly pageUrl: string;
}

const sum = <T>(list: readonly T[], pick: (item: T) => number | null) => list.reduce((n, x) => n + (pick(x) ?? 0), 0);

export function metricsOf(source: MetricSource): Metric[] {
  const out: Metric[] = [];
  const add = (name: string, value: number | null | undefined, basis: Metric["basis"] = "measured") => {
    if (value !== null && value !== undefined && Number.isFinite(value)) {
      out.push({ name, value, unit: metricDefinition(name).unit, basis });
    }
  };
  const { telemetry, requests, audit, rendering, coverage, journey } = source;
  if (telemetry) {
    for (const vital of telemetry.vitals) add(vital.name, vital.value);
    if (!telemetry.unsupported.includes("longtask")) {
      const tasks = telemetry.marks.filter((m) => m.kind === "longtask");
      add("long-tasks", tasks.length);
      add(
        "long-task-excess",
        sum(tasks, (t) => Math.max(0, t.durationUs / 1000 - 50)),
      );
    }
    for (const name of ["js-heap-used", "dom-nodes"] as const) {
      add(name, telemetry.samples.findLast((s) => s.name === name)?.value);
    }
  }
  if (requests) {
    const ofType = (type: string) => requests.filter((r) => r.type === type);
    add("requests", requests.length);
    add("failed-requests", requests.filter((r) => r.state === "failed" || (r.status ?? 0) >= 400).length);
    add("third-party-requests", requests.filter((r) => !isFirstParty(r.url, source.pageUrl, source.firstParty)).length);
    add(
      "transfer-bytes",
      sum(requests, (r) => r.encodedBytes),
    );
    add(
      "script-bytes",
      sum(ofType("Script"), (r) => r.decodedBytes),
    );
    add(
      "image-bytes",
      sum(ofType("Image"), (r) => r.decodedBytes),
    );
  }
  if (rendering) {
    add("dropped-frames", rendering.dropped);
    if (rendering.refreshMs !== null) add("slow-frames", rendering.slow.length);
  }
  const scripts = coverage?.entries.filter((e) => e.kind === "js") ?? [];
  const units = sum(scripts, (e) => e.units);
  if (units) add("unused-script-ratio", 1 - sum(scripts, (e) => e.usedUnits) / units);
  if (audit) {
    for (const { id, score } of audit.categories) {
      const name = `lighthouse-${id}`;
      if (["performance", "accessibility", "best-practices", "seo"].includes(id) && score !== null) {
        add(name, Math.round(score * 100), "modelled");
      }
    }
    const numeric = (id: string) => audit.audits.find((a) => a.id === id)?.numericValue;
    add("lighthouse-tbt", numeric("total-blocking-time"), "modelled");
    add("lighthouse-lcp", numeric("largest-contentful-paint"), "modelled");
  }
  const segments = Map.groupBy(journey?.measures ?? [], (m) => m.name);
  for (const [name, runs] of segments) add(`${MEASURE_PREFIX}${name}`, median(runs.map((m) => m.endMs - m.startMs)));
  return out;
}

/** The condition that each capture setting shows up as. */
export const CONDITION_OF: Record<keyof CaptureConfig, string> = {
  device: "device",
  orientation: "device",
  network: "network",
  cpuSlowdown: "cpuSlowdown",
  cache: "cache",
  serviceWorkers: "serviceWorkers",
  mode: "collector",
  screenshots: "collector",
  captureSource: "collector",
  headless: "window",
  persistProfile: "profile",
  locale: "locale",
  timezone: "locale",
  maxDurationSec: "maxDuration",
  blockUrls: "blockUrls",
};

/** Raise when a change to Lagball itself makes old and new measurements incomparable. */
const METHOD_VERSION = "1";

export const hostText = ({ os, cpu, cores, memoryGiB }: Manifest["host"]) =>
  `${os}, ${cpu}, ${cores} threads, ${memoryGiB} GiB`;

/** Every setting that can move a measurement. Values are strings so they can be shown side by side. */
export function conditionsOf(manifest: Manifest, scenario: string): Record<string, string> {
  const { config, browser, host } = manifest;
  return {
    kind: "recording",
    url: manifest.url,
    scenario,
    browser: `${browser.product} ${browser.version}`,
    device: `${config.device}${config.orientation ? ` ${config.orientation}` : ""}`,
    network: config.network,
    cpuSlowdown: `${config.cpuSlowdown}x`,
    cache: config.cache,
    serviceWorkers: config.serviceWorkers,
    collector: `${config.mode}${config.screenshots ? " with screenshots" : ""}`,
    window: config.headless ? "headless" : "headed",
    profile: config.persistProfile ? "project profile" : "fresh",
    locale: `${config.locale}, ${config.timezone}`,
    blockUrls: config.blockUrls.join(", ") || "none",
    maxDuration: `${config.maxDurationSec} s`,
    host: hostText(host),
    method: METHOD_VERSION,
  };
}

export function auditConditions(audit: AuditSummary, browser: string, host: string): Record<string, string> {
  return {
    kind: "audit",
    url: audit.url,
    browser,
    device: audit.formFactor,
    network: `${audit.throttlingMethod} throttling${audit.throttlingValues ? ` (${audit.throttlingValues})` : ""}`,
    collector: `Lighthouse ${audit.lighthouseVersion}`,
    host,
    method: METHOD_VERSION,
  };
}
