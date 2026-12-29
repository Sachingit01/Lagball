// Pure request model. CDP events may arrive out of order, so every update tolerates missing predecessors.
import { type NetworkRequest, type Phases, redactText, redactUrl } from "@lagball/contracts";

// Only headers that explain caching and delivery. Cookies and authorization are never read.
const SAFE_HEADERS = new Set([
  "accept-ranges",
  "access-control-allow-origin",
  "age",
  "cache-control",
  "content-encoding",
  "content-length",
  "content-type",
  "date",
  "etag",
  "expires",
  "if-modified-since",
  "if-none-match",
  "last-modified",
  "server-timing",
  "timing-allow-origin",
  "vary",
]);

function safeHeaders(headers: Record<string, string> | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers ?? {})
      .map(([name, value]) => [name.toLowerCase(), value.slice(0, 500)] as const)
      .filter(([name]) => SAFE_HEADERS.has(name)),
  );
}

export interface Timing {
  requestTime: number;
  dnsStart: number;
  dnsEnd: number;
  connectStart: number;
  connectEnd: number;
  sslStart: number;
  sslEnd: number;
  sendStart: number;
  sendEnd: number;
  receiveHeadersEnd: number;
}

export interface CdpResponse {
  url: string;
  status: number;
  headers: Record<string, string>;
  requestHeaders?: Record<string, string>;
  mimeType: string;
  protocol?: string;
  fromDiskCache?: boolean;
  fromServiceWorker?: boolean;
  connectionReused: boolean;
  timing?: Timing;
}

/** Phase durations in ms. A phase the browser did not report, or a negative one, is null. */
export function phasesOf(timing: Timing, issuedAt: number, endedAt: number | null): Phases {
  const span = (from: number, to: number) => (from >= 0 && to >= from ? to - from : null);
  const tls = span(timing.sslStart, timing.sslEnd);
  const connect = span(timing.connectStart, timing.connectEnd);
  const firstNetwork = [timing.dnsStart, timing.connectStart, timing.sendStart].find((v) => v >= 0);
  const before = (timing.requestTime - issuedAt) * 1000;
  return {
    queued: firstNetwork === undefined || before + firstNetwork < 0 ? null : before + firstNetwork,
    dns: span(timing.dnsStart, timing.dnsEnd),
    // TLS happens inside the connect interval; report TCP alone so the two are not counted twice.
    connect: connect === null ? null : connect - (tls ?? 0),
    tls,
    send: span(timing.sendStart, timing.sendEnd),
    wait: span(timing.sendEnd, timing.receiveHeadersEnd),
    receive: endedAt === null ? null : span(timing.receiveHeadersEnd, (endedAt - timing.requestTime) * 1000),
  };
}

interface Entry {
  request: NetworkRequest;
  issuedAt: number;
  endedAt: number | null;
  timing: Timing | null;
}

export function createNetworkModel(limit = 20_000) {
  const all: Entry[] = [];
  const current = new Map<string, Entry>();
  const revalidated = new Map<string, number>();
  const fromMemory = new Set<string>();
  let dropped = 0;

  const update = (id: string, change: Partial<NetworkRequest>) => {
    const entry = current.get(id);
    if (entry) Object.assign(entry.request, change);
    return entry;
  };

  function respond(entry: Entry, response: CdpResponse): void {
    const cache = response.fromServiceWorker ? "service-worker" : response.fromDiskCache ? "disk" : null;
    entry.timing = response.timing ?? null;
    Object.assign(entry.request, {
      status: response.status,
      mimeType: response.mimeType,
      protocol: response.protocol ?? null,
      connectionReused: response.connectionReused,
      cache: cache ?? entry.request.cache,
      responseHeaders: safeHeaders(response.headers),
    });
  }

  return {
    willBeSent(e: {
      requestId: string;
      timestamp: number;
      request: { url: string; method: string; headers: Record<string, string>; initialPriority?: string };
      redirectResponse?: CdpResponse;
      type?: string;
      frameId?: string;
      initiator: {
        type: string;
        url?: string;
        lineNumber?: number;
        stack?: { callFrames: { url: string; lineNumber: number }[] };
      };
    }): void {
      const previous = current.get(e.requestId);
      let hop = 0;
      if (previous && e.redirectResponse) {
        respond(previous, e.redirectResponse);
        previous.endedAt = e.timestamp;
        previous.request.state = "redirected";
        hop = previous.request.hop + 1;
      }
      if (all.length >= limit) {
        dropped++;
        current.delete(e.requestId);
        return;
      }
      const frame = e.initiator.stack?.callFrames[0];
      const initiatorUrl = frame?.url || e.initiator.url;
      const entry: Entry = {
        issuedAt: e.timestamp,
        endedAt: null,
        timing: null,
        request: {
          id: `${e.requestId}:${hop}`,
          requestId: e.requestId,
          hop,
          url: redactUrl(e.request.url),
          method: e.request.method,
          type: e.type ?? "Other",
          status: null,
          protocol: null,
          mimeType: null,
          priority: e.request.initialPriority ?? null,
          initiator: {
            type: e.initiator.type,
            url: initiatorUrl ? redactUrl(initiatorUrl) : null,
            line: frame?.lineNumber ?? e.initiator.lineNumber ?? null,
          },
          frameId: e.frameId ?? null,
          startMs: 0,
          endMs: null,
          state: "pending",
          errorText: null,
          cache: null,
          encodedBytes: null,
          decodedBytes: null,
          connectionReused: null,
          phases: null,
          requestHeaders: safeHeaders(e.request.headers),
          responseHeaders: {},
        },
      };
      all.push(entry);
      current.set(e.requestId, entry);
    },
    response(e: { requestId: string; type: string; response: CdpResponse }): void {
      const entry = current.get(e.requestId);
      if (!entry) return;
      respond(entry, e.response);
      entry.request.type = e.type;
    },
    /** Only the wire status shows a 304 revalidation; responseReceived reports the cached 200. */
    responseExtra(e: { requestId: string; statusCode: number }): void {
      if (e.statusCode === 304) revalidated.set(e.requestId, e.statusCode);
    },
    servedFromCache(requestId: string): void {
      fromMemory.add(requestId);
    },
    priorityChanged(requestId: string, priority: string): void {
      update(requestId, { priority });
    },
    data(e: { requestId: string; dataLength: number }): void {
      const entry = current.get(e.requestId);
      if (entry) entry.request.decodedBytes = (entry.request.decodedBytes ?? 0) + e.dataLength;
    },
    finished(e: { requestId: string; timestamp: number; encodedDataLength: number }): void {
      const entry = update(e.requestId, { state: "finished", encodedBytes: e.encodedDataLength });
      if (entry) entry.endedAt = e.timestamp;
    },
    failed(e: {
      requestId: string;
      timestamp: number;
      errorText: string;
      canceled?: boolean;
      blockedReason?: string;
    }): void {
      const errorText = redactText(e.blockedReason ?? (e.canceled ? "canceled" : e.errorText));
      const entry = update(e.requestId, { state: "failed", errorText });
      if (entry) entry.endedAt = e.timestamp;
    },
    clear(): void {
      all.length = 0;
      dropped = 0;
      for (const list of [current, revalidated, fromMemory]) list.clear();
    },
    counts(): { requests: number; failed: number; dropped: number } {
      return { requests: all.length, failed: all.filter((e) => e.request.state === "failed").length, dropped };
    },
    /** Final rows with times relative to the recording start (monotonic seconds). */
    snapshot(startSeconds: number): NetworkRequest[] {
      return all.map(({ request, issuedAt, endedAt, timing }) => {
        const is304 = request.hop === 0 && revalidated.has(request.requestId);
        const memory = fromMemory.has(request.requestId);
        return {
          ...request,
          cache: is304 ? "revalidated" : memory ? "memory" : request.cache,
          startMs: (issuedAt - startSeconds) * 1000,
          endMs: endedAt === null ? null : (endedAt - startSeconds) * 1000,
          // Cached responses keep the timing of the original fetch, which would be wrong here.
          phases: timing && !memory && request.cache !== "disk" ? phasesOf(timing, issuedAt, endedAt) : null,
        };
      });
    },
  };
}
export type NetworkModel = ReturnType<typeof createNetworkModel>;
