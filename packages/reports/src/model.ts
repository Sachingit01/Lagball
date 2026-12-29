// The report as data. HTML and PDF are renderings of exactly this.
import type {
  Annotation,
  BudgetResult,
  Comparison,
  Finding,
  Metric,
  NetworkRequest,
  Session,
} from "@lagball/contracts";

export interface ReportSession {
  readonly session: Session;
  readonly role: "baseline" | "candidate";
  readonly metrics: readonly Metric[];
  readonly partial: readonly string[];
  readonly annotations: readonly Annotation[];
}

export interface Report {
  readonly format: "pulse-report";
  readonly version: 1;
  readonly generatedAt: string;
  readonly project: string;
  readonly sessions: readonly ReportSession[];
  readonly comparison: Comparison | null;
  readonly budgets: readonly BudgetResult[];
  /** From the newest candidate session. */
  readonly findings: readonly Finding[];
  readonly largestRequests: readonly Pick<
    NetworkRequest,
    "url" | "type" | "status" | "encodedBytes" | "decodedBytes"
  >[];
  readonly limitations: readonly string[];
  readonly retest: readonly string[];
}

export const REPORT_LIMITATIONS = [
  "These are lab measurements from one machine. They are not field data and do not show compliance with field thresholds.",
  "Emulated devices and throttling do not represent real hardware or networks.",
  "Lighthouse values are modelled and are kept apart from measured values.",
  "Automated accessibility and SEO checks do not establish conformance or ranking.",
  "Headers, bodies, cookies and input values are not included. Sensitive URL parameters are redacted by name, so review URLs before sharing.",
];

export const RETEST = [
  "Use the same machine, browser version and conditions listed for the sessions.",
  "Record at least 3 runs before and after a change, 5 or more for an important decision.",
  "Compare the medians, and treat a result marked inconclusive as no evidence of change.",
];
