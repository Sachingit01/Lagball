// Deterministic rules over observed data. Every finding names its evidence.
import type {
  AllocationSite,
  AuditSummary,
  CodePlace,
  CoverageView,
  CpuFunction,
  CpuView,
  Finding,
  HeapObject,
  LeakSuspect,
  NetworkRequest,
  PageResources,
  RenderingView,
  Telemetry,
} from "@lagball/contracts";
import { redactUrl } from "@lagball/contracts";

export interface PageError {
  readonly text: string;
  /** Known only for the live page: recordings keep the text alone. */
  readonly place: CodePlace | null;
}
export interface MemoryEvidence {
  readonly snapshots: number;
  readonly suspects: readonly LeakSuspect[];
  /** Detached nodes of the newest snapshot. */
  readonly detached: readonly HeapObject[];
  readonly allocations: readonly AllocationSite[] | null;
}

export interface Evidence {
  readonly telemetry: Telemetry | null;
  readonly requests: readonly NetworkRequest[];
  readonly audit: AuditSummary | null;
  readonly page?: PageResources | null;
  readonly coverage?: CoverageView | null;
  readonly rendering?: RenderingView | null;
  readonly cpu?: CpuView | null;
  /** Reading heap snapshots is slow, so only callers that need them pass them. */
  readonly memory?: MemoryEvidence | null;
  /** Errors of the live page. For recordings they are read from the telemetry. */
  readonly errors?: readonly PageError[];
}

type Rule = (evidence: Evidence) => Finding[];
type Draft = Omit<Finding, "ruleVersion">;
const finding = (draft: Draft): Finding => ({ ruleVersion: 1, ...draft });
const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;
const requestEvidence = (list: readonly NetworkRequest[]) =>
  list.slice(0, 20).map((r) => ({ source: "network", ref: r.id, startMs: r.startMs }));

// Thresholds are web.dev's field guidance; here they are applied to one lab observation.
const VITAL_LIMITS = {
  LCP: {
    good: 2500,
    poor: 4000,
    unit: "ms",
    fix: "Reduce the largest delay component: server response, resource load delay, load time or render delay.",
  },
  CLS: {
    good: 0.1,
    poor: 0.25,
    unit: "",
    fix: "Reserve space for late content and media; avoid inserting content above existing content.",
  },
  INP: {
    good: 200,
    poor: 500,
    unit: "ms",
    fix: "Shorten the event handlers and yield to the main thread before heavy work.",
  },
} as const;

const vitals: Rule = ({ telemetry }) =>
  (telemetry?.vitals ?? []).flatMap((vital) => {
    const limit = VITAL_LIMITS[vital.name as keyof typeof VITAL_LIMITS];
    if (!limit || vital.value <= limit.good) return [];
    const parts = Object.entries(vital.attribution)
      .map(([k, v]) => `${k}: ${typeof v === "number" ? Math.round(v) : v}`)
      .join("; ");
    return finding({
      ruleId: `vital-${vital.name.toLowerCase()}`,
      severity: vital.value > limit.poor ? "critical" : "warning",
      title: `${vital.name} above the good threshold`,
      detail: `Observed ${vital.name === "CLS" ? vital.value.toFixed(3) : `${Math.round(vital.value)} ms`} (good: ${limit.good}${limit.unit}). One lab run, not field p75. ${parts}`,
      basis: "measured",
      confidence: "medium",
      evidence: [{ source: "web-vitals", ref: vital.name, startMs: vital.t / 1000 }],
      fix: limit.fix,
      verify: "Record again with the same settings, several times, and compare the median.",
    });
  });

const longTasks: Rule = ({ telemetry }) => {
  const tasks = (telemetry?.marks ?? []).filter((m) => m.kind === "longtask" && m.durationUs > 50_000);
  if (!tasks.length) return [];
  const blocking = tasks.reduce((sum, task) => sum + task.durationUs / 1000 - 50, 0);
  return [
    finding({
      ruleId: "long-tasks",
      severity: blocking > 200 ? "warning" : "info",
      title: `${tasks.length} long task(s) blocked the main thread`,
      detail: `${Math.round(blocking)} ms beyond the 50 ms budget across the whole recording. This is not Lighthouse TBT.`,
      basis: "measured",
      confidence: "high",
      evidence: tasks
        .slice(0, 20)
        .map((t) => ({ source: "longtask", ref: `${Math.round(t.durationUs / 1000)} ms`, startMs: t.t / 1000 })),
      fix: "Record in CPU mode to find the functions, then split or defer that work.",
      verify: "Record again and check the long task count and durations.",
    }),
  ];
};

const failed: Rule = ({ requests }) => {
  const bad = requests.filter((r) => (r.state === "failed" && r.errorText !== "canceled") || (r.status ?? 0) >= 400);
  if (!bad.length) return [];
  return [
    finding({
      ruleId: "failed-requests",
      severity: "warning",
      title: `${bad.length} request(s) failed`,
      detail: bad
        .slice(0, 3)
        .map((r) => `${r.status ?? r.errorText} ${r.url}`)
        .join("\n"),
      basis: "measured",
      confidence: "high",
      evidence: requestEvidence(bad),
      fix: "Fix or remove the requests that fail.",
      verify: "Record again and filter the network table by failed status.",
    }),
  ];
};

const large: Rule = ({ requests }) => {
  const big = requests.filter((r) => (r.decodedBytes ?? 0) > 500 * 1024);
  if (!big.length) return [];
  return [
    finding({
      ruleId: "large-resources",
      severity: "warning",
      title: `${big.length} resource(s) larger than 500 KB decoded`,
      detail: big
        .slice(0, 5)
        .map((r) => `${kb(r.decodedBytes ?? 0)} ${r.url}`)
        .join("\n"),
      basis: "measured",
      confidence: "high",
      evidence: requestEvidence(big),
      fix: "Split code, resize or re-encode images, and load large assets only when needed.",
      verify: "Record again and compare decoded sizes.",
    }),
  ];
};

const oversizedImages: Rule = ({ page, requests }) => {
  const types = new Map(requests.map((r) => [r.url, r.mimeType ?? ""]));
  const big = (page?.images ?? []).filter((i) => {
    const needed = i.width * i.height * (page?.dpr ?? 1) ** 2;
    return needed > 0 && i.naturalWidth * i.naturalHeight > needed * 4 && !types.get(i.url)?.includes("svg");
  });
  if (!big.length) return [];
  return [
    finding({
      ruleId: "oversized-images",
      severity: "info",
      title: `${big.length} image(s) with more than four times the pixels they are shown at`,
      detail: big
        .slice(0, 5)
        .map(
          (i) =>
            `${i.naturalWidth}x${i.naturalHeight} shown at ${Math.round(i.width)}x${Math.round(i.height)}: ${i.url}`,
        )
        .join("\n"),
      basis: "measured",
      confidence: "medium",
      evidence: requestEvidence(requests.filter((r) => big.some((i) => i.url === r.url))),
      fix: "Serve sizes that fit the layout, with srcset and sizes. The saving depends on the image and needs a real conversion to measure.",
      verify: "Record again with the same device and compare the image bytes.",
    }),
  ];
};

const unusedCode: Rule = ({ coverage }) => {
  const scripts = (coverage?.entries ?? []).filter((e) => e.kind === "js");
  const unused = scripts.reduce((n, e) => n + e.units - e.usedUnits, 0);
  const total = scripts.reduce((n, e) => n + e.units, 0);
  if (unused < 100_000 || unused < total / 2) return [];
  return [
    finding({
      ruleId: "unexecuted-script",
      severity: "info",
      title: `${Math.round((unused / total) * 100)}% of the script text did not run in this recording`,
      detail: scripts
        .slice(0, 5)
        .map(
          (e) =>
            `${(e.units - e.usedUnits).toLocaleString("en")} of ${e.units.toLocaleString("en")} characters: ${e.url}`,
        )
        .join("\n"),
      basis: "measured",
      confidence: "low",
      evidence: scripts.slice(0, 20).map((e) => ({ source: "coverage", ref: e.url, startMs: null })),
      fix: "Look for features that could load on demand. Other pages, states and browsers may need this code, so one recording is no reason to delete it.",
      verify: "Repeat the recording with a journey that covers more of the page.",
    }),
  ];
};

const COMPRESSIBLE = /^(text\/|application\/(javascript|json|xml|manifest)|image\/svg)/;
const uncompressed: Rule = ({ requests }) => {
  const plain = requests.filter(
    (r) =>
      r.status === 200 &&
      r.cache === null &&
      COMPRESSIBLE.test(r.mimeType ?? "") &&
      (r.decodedBytes ?? 0) > 1400 &&
      !r.responseHeaders["content-encoding"],
  );
  if (!plain.length) return [];
  const local = plain.every((r) => /^https?:\/\/(localhost|127\.|\[::1\])/.test(r.url));
  return [
    finding({
      ruleId: "uncompressed-text",
      severity: "info",
      title: `${plain.length} text response(s) sent without compression`,
      detail: `${kb(plain.reduce((sum, r) => sum + (r.decodedBytes ?? 0), 0))} of text had no content-encoding header.${local ? " These come from a local server, which may differ from production." : ""}`,
      basis: "measured",
      confidence: local ? "low" : "high",
      evidence: requestEvidence(plain),
      fix: "Enable Brotli or gzip for text responses.",
      verify: "Record again and check the content-encoding response header.",
    }),
  ];
};

const uncached: Rule = ({ requests }) => {
  const list = requests.filter(
    (r) =>
      r.status === 200 &&
      ["Script", "Stylesheet", "Image", "Font"].includes(r.type) &&
      !r.url.startsWith("data:") &&
      !r.responseHeaders["cache-control"] &&
      !r.responseHeaders.expires,
  );
  if (!list.length) return [];
  return [
    finding({
      ruleId: "no-cache-policy",
      severity: "info",
      title: `${list.length} static resource(s) without an explicit cache policy`,
      detail: list
        .slice(0, 5)
        .map((r) => r.url)
        .join("\n"),
      basis: "measured",
      confidence: "medium",
      evidence: requestEvidence(list),
      fix: "Send Cache-Control; use long max-age with fingerprinted file names.",
      verify: "Record with cache set to warm and check which requests are served from cache.",
    }),
  ];
};

export const isFailedAudit = ({ score, mode }: AuditSummary["audits"][number]) =>
  score !== null && score < 0.9 && (mode === "binary" || mode === "metricSavings" || mode === "numeric");

const audits: Rule = ({ audit }) => {
  if (!audit) return [];
  const axe = (audit.axe?.violations ?? []).map((v) =>
    finding({
      ruleId: `axe-${v.id}`,
      severity: v.impact === "critical" || v.impact === "serious" ? "warning" : "info",
      title: v.help,
      detail: `${v.nodes.length} element(s): ${v.nodes.slice(0, 3).join(", ")}. Automated checks do not establish WCAG conformance.`,
      basis: "measured",
      confidence: "high",
      evidence: v.nodes.slice(0, 20).map((node) => ({ source: "axe", ref: node, startMs: null })),
      fix: `See ${v.helpUrl}`,
      verify: "Run the audit again, then check keyboard and screen reader behaviour by hand.",
    }),
  );
  // An audit can belong to several categories.
  const lighthouse = [...new Map(audit.audits.map((a) => [a.id, a])).values()].filter(isFailedAudit).map((a) =>
    finding({
      ruleId: `lighthouse-${a.id}`,
      severity: (a.score ?? 0) < 0.5 ? "warning" : "info",
      title: a.title,
      detail: `${a.displayValue ? `${a.displayValue}. ` : ""}${a.description}`.slice(0, 500),
      basis: "modelled",
      confidence: "medium",
      evidence: [{ source: "lighthouse", ref: a.id, startMs: null }],
      fix: "Open this check in the Audit view, which lists the affected resources and elements.",
      verify: "Run the audit again with the same form factor.",
    }),
  );
  return [...axe, ...lighthouse];
};

/** Failed loads are reported by the network rule already. */
const ERROR_LEVELS = new Set(["error", "exception"]);
export const pageErrors = ({ telemetry, errors }: Evidence): readonly PageError[] => {
  const all =
    errors ??
    (telemetry?.console ?? []).filter((e) => ERROR_LEVELS.has(e.level)).map((e) => ({ text: e.text, place: null }));
  return all.filter((e) => !e.text.startsWith("Failed to load resource"));
};
const scriptErrors: Rule = (evidence) => {
  const list = [...new Map(pageErrors(evidence).map((e) => [e.text, e])).values()];
  if (!list.length) return [];
  return [
    finding({
      ruleId: "script-errors",
      severity: "warning",
      title: `${list.length} different error(s) in the console`,
      detail: list
        .slice(0, 3)
        .map((e) => e.text.slice(0, 300))
        .join("\n"),
      basis: "measured",
      confidence: "high",
      evidence: list.slice(0, 20).map((e) => ({ source: "console", ref: e.text.slice(0, 300), startMs: null })),
      fix: "Fix the code that throws or logs each error.",
      verify: "Record the same steps again and check that the console has no error.",
    }),
  ];
};

// The limits of the next two rules are Lagball's own, chosen to leave out what nobody notices.
const SLOW_FRAME_SHARE = 0.05;
const slowFrames: Rule = ({ rendering }) => {
  if (!rendering || rendering.refreshMs === null || !rendering.slow.length) return [];
  const { slow, drawn, dropped, slowFactor } = rendering;
  const longest = Math.max(...slow.map((f) => f.durationMs));
  return [
    finding({
      ruleId: "slow-frames",
      severity: slow.length > drawn * SLOW_FRAME_SHARE ? "warning" : "info",
      title: `${slow.length} slow frame(s)`,
      detail: `${slow.length} of ${drawn} drawn frames took longer than ${slowFactor} refresh intervals, the longest ${Math.round(longest)} ms. ${dropped} frame(s) were dropped.`,
      basis: "measured",
      confidence: "medium",
      evidence: slow
        .toSorted((a, b) => b.durationMs - a.durationMs)
        .slice(0, 20)
        .map((f) => ({ source: "frame", ref: `${Math.round(f.durationMs)} ms`, startMs: f.startMs })),
      fix: "Look at what ran on the main thread during these frames, then shorten or split that work.",
      verify: "Record the same steps in Rendering mode and compare slow and dropped frames.",
    }),
  ];
};

const HOT_MS = 50;
const codeAt = (f: CpuFunction) => `${f.name} ${redactUrl(f.url)}:${f.line + 1}`;
export const hotFunctions = (cpu: CpuView | null | undefined) =>
  (cpu?.functions ?? []).filter((f) => f.url && f.selfMs >= HOT_MS).toSorted((a, b) => b.selfMs - a.selfMs);
const hotCode: Rule = ({ cpu }) => {
  const hot = hotFunctions(cpu);
  if (!cpu || !hot.length) return [];
  return [
    finding({
      ruleId: "hot-functions",
      severity: (hot[0]?.selfMs ?? 0) >= HOT_MS * 4 ? "warning" : "info",
      title: `${hot.length} function(s) used ${HOT_MS} ms or more of processor time each`,
      detail: hot
        .slice(0, 5)
        .map((f) => `${Math.round(f.selfMs)} ms ${codeAt(f)}`)
        .join("\n"),
      basis: "measured",
      confidence: "medium",
      evidence: hot.slice(0, 20).map((f) => ({ source: "cpu", ref: codeAt(f), startMs: null })),
      fix: "Do less in these functions, call them less often, or move the work off the main thread.",
      verify: "Record the same steps in CPU mode and compare the self time of these functions.",
    }),
  ];
};

const leaks: Rule = ({ memory }) => {
  if (!memory) return [];
  const { suspects, detached, snapshots } = memory;
  return [
    ...(suspects.length
      ? [
          finding({
            ruleId: "leak-suspects",
            severity: "warning",
            title: `${suspects.length} constructor(s) grew in every heap snapshot`,
            detail: suspects
              .slice(0, 5)
              .map((s) => `${s.constructorName}: ${s.counts.join(", ")} objects`)
              .join("\n"),
            basis: "measured",
            confidence: "low",
            evidence: suspects.slice(0, 20).map((s) => ({ source: "heap", ref: s.constructorName, startMs: null })),
            fix: "Check what keeps these objects alive. A cache or a list that is meant to grow looks the same.",
            verify: `Repeat the same actions with ${snapshots} snapshots and check that the counts stay level.`,
          }),
        ]
      : []),
    ...(detached.length
      ? [
          finding({
            ruleId: "detached-nodes",
            severity: "info",
            title: `${detached.length} detached DOM node(s) still in memory`,
            detail: detached
              .slice(0, 5)
              .map((o) => `${o.name} keeps ${kb(o.retainedBytes)}`)
              .join("\n"),
            basis: "measured",
            confidence: "medium",
            evidence: detached.slice(0, 20).map((o) => ({ source: "heap", ref: `${o.name} @${o.id}`, startMs: null })),
            fix: "Remove the references to elements that left the page: listeners, timers, closures and lists.",
            verify: "Take a snapshot after the same actions and check the detached nodes.",
          }),
        ]
      : []),
  ];
};

const RULES: readonly Rule[] = [
  vitals,
  longTasks,
  failed,
  large,
  oversizedImages,
  unusedCode,
  uncompressed,
  uncached,
  scriptErrors,
  slowFrames,
  hotCode,
  leaks,
  audits,
];
const ORDER = { critical: 0, warning: 1, info: 2 };

export function findFindings(evidence: Evidence): Finding[] {
  return RULES.flatMap((rule) => rule(evidence)).sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}
