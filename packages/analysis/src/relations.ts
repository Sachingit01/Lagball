// Links between evidence. Only "initiator" and "attributed-to" are reported by the browser.
import type { CpuView, NetworkRequest, Telemetry, TraceView } from "@lagball/contracts";

export interface Relation {
  readonly type: "initiator" | "attributed-to" | "overlap";
  readonly from: string;
  readonly to: string;
  readonly source: string;
  readonly confidence: "observed" | "temporal only";
  readonly requestId?: string;
}

const name = (url: string) => (URL.canParse(url) ? new URL(url).pathname || url : url);

export function relationsForRequest(
  request: NetworkRequest,
  requests: readonly NetworkRequest[],
  telemetry: Telemetry | null,
): Relation[] {
  const out: Relation[] = [];
  const { url, initiator } = request;
  if (initiator.url) {
    out.push({
      type: "initiator",
      from: `${name(initiator.url)}${initiator.line === null ? "" : `:${initiator.line + 1}`}`,
      to: name(url),
      source: `CDP initiator (${initiator.type})`,
      confidence: "observed",
    });
  }
  for (const other of requests) {
    if (other.initiator.url === url && other.id !== request.id) {
      out.push({
        type: "initiator",
        from: name(url),
        to: name(other.url),
        source: "CDP initiator",
        confidence: "observed",
        requestId: other.id,
      });
    }
  }
  if (telemetry?.vitals.some((v) => v.name === "LCP" && v.attribution.url === url)) {
    out.push({
      type: "attributed-to",
      from: "LCP",
      to: name(url),
      source: "web-vitals attribution",
      confidence: "observed",
      requestId: request.id,
    });
  }
  return out;
}

export function relationsForRange(
  [from, to]: readonly [number, number],
  requests: readonly NetworkRequest[],
  trace: TraceView | null,
  cpu: CpuView | null,
): Relation[] {
  const range = `${Math.round(from)} to ${Math.round(to)} ms`;
  const overlap = (other: string, source: string, requestId?: string): Relation => ({
    type: "overlap",
    from: range,
    to: other,
    source,
    confidence: "temporal only",
    ...(requestId ? { requestId } : {}),
  });
  return [
    ...requests
      .filter((r) => r.startMs <= to && (r.endMs ?? Number.POSITIVE_INFINITY) >= from)
      .slice(0, 30)
      .map((r) => overlap(name(r.url), "network", r.id)),
    ...(trace?.longTasks ?? []).map((t) => overlap(`long task of ${Math.round(t.durationMs)} ms`, "trace")),
    ...(cpu?.functions ?? [])
      .filter((f) => f.selfMs > 0)
      .slice(0, 8)
      .map((f) => overlap(`${f.name} (${f.selfMs.toFixed(1)} ms self)`, "CPU samples")),
  ];
}
