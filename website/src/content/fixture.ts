// Values that Lagball measured on its own test pages on 2026-12-29 (fixtures/site.ts and fixtures/lab.ts, Chrome
// 159.0.8154.107). The demonstrations on this website use them, and say that they come from a test page.

export interface FixtureRequest {
  readonly path: string;
  readonly type: string;
  readonly status: string;
  readonly startMs: number;
  readonly durationMs: number;
  readonly transfer: string;
  readonly failed: boolean;
  readonly note: string;
}
const request = (
  path: string,
  type: string,
  status: string,
  startMs: number,
  durationMs: number,
  transfer: string,
  note: string,
): FixtureRequest => ({ path, type, status, startMs, durationMs, transfer, note, failed: !/^[23]/.test(status) });

export const FIXTURE_TOTAL_MS = 340;
export const FIXTURE_REQUESTS: readonly FixtureRequest[] = [
  request("/", "Document", "200", 9.04, 5.12, "2.0 KB", "The document. Everything below is requested because of it."),
  request(
    "/style.css",
    "Stylesheet",
    "200",
    21,
    8.6,
    "231 B",
    "Found by the parser, right after the document arrived.",
  ),
  request(
    "/image.svg",
    "Image",
    "200",
    21,
    310,
    "4.2 KB",
    "LCP is attributed to this image. It waited 302 ms for the first byte and downloaded in 0.31 ms, so a smaller file would not help. The server has to answer sooner.",
  ),
  request("/pixel.svg", "Image", "200", 21, 10, "240 B", "Small and quick. Nothing depends on it."),
  request(
    "/api/data?token=REDACTED",
    "Fetch",
    "200",
    64,
    153,
    "215 B",
    "The token in the address was replaced before the request was stored.",
  ),
  request(
    "/redirect",
    "Fetch",
    "302",
    64,
    4.97,
    "n/a",
    "A redirect. It costs one more round trip before the real answer.",
  ),
  request(
    "/missing",
    "Fetch",
    "404",
    64,
    3.38,
    "208 B",
    "The file does not exist. The finding about failed requests lists it.",
  ),
  request(
    "/drop",
    "Fetch",
    "failed",
    64,
    6,
    "n/a",
    "The server closed the connection without an answer: net::ERR_EMPTY_RESPONSE.",
  ),
  request(
    "localhost/api/data?cors=1",
    "Fetch",
    "failed",
    65,
    269,
    "n/a",
    "Another origin that did not allow the request, so the page cannot read the answer: net::ERR_FAILED.",
  ),
  request("/api/data", "Fetch", "200", 69, 153, "215 B", "The answer that the redirect led to."),
  request(
    "/favicon.ico",
    "Other",
    "404",
    338,
    1.57,
    "208 B",
    "The browser asks for an icon by itself, after the page has loaded.",
  ),
];

export interface FixtureMetric {
  readonly id: string;
  readonly label: string;
  readonly unit: "ms" | "";
  readonly baseline: { readonly median: number; readonly min: number; readonly max: number };
  readonly candidate: { readonly median: number; readonly min: number; readonly max: number };
  readonly change: string;
  readonly verdict: "improved" | "regressed" | "unchanged";
  readonly reason: string;
}
const BEYOND = "Beyond the practical threshold and twice the typical deviation";
const BELOW = "Below the practical threshold";

/** Three runs on each side. The candidate blocked one script. */
export const FIXTURE_COMPARISON: readonly FixtureMetric[] = [
  {
    id: "lcp",
    label: "LCP",
    unit: "ms",
    baseline: { median: 196, min: 188, max: 200 },
    candidate: { median: 40, min: 40, max: 40 },
    change: "-79.6%",
    verdict: "improved",
    reason: BEYOND,
  },
  {
    id: "long-tasks",
    label: "Long task time beyond 50 ms",
    unit: "ms",
    baseline: { median: 131, min: 130, max: 131 },
    candidate: { median: 31, min: 31, max: 32 },
    change: "-76.3%",
    verdict: "improved",
    reason: BEYOND,
  },
  {
    id: "inp",
    label: "INP",
    unit: "ms",
    baseline: { median: 80, min: 80, max: 80 },
    candidate: { median: 80, min: 80, max: 88 },
    change: "0.0%",
    verdict: "unchanged",
    reason: BELOW,
  },
  {
    id: "failed",
    label: "Failed requests",
    unit: "",
    baseline: { median: 1, min: 1, max: 1 },
    candidate: { median: 2, min: 2, max: 2 },
    change: "+100.0%",
    verdict: "regressed",
    reason: BEYOND,
  },
];
