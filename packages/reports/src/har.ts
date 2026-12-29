// HAR 1.2 from redacted request rows. A request without real timings is left out, not filled with zeros.
import type { NetworkRequest } from "@lagball/contracts";

interface HarInput {
  readonly requests: readonly NetworkRequest[];
  readonly startedAt: string;
  readonly pageUrl: string;
  readonly browser: { readonly product: string; readonly version: string };
}

const headerList = (headers: Record<string, string>) =>
  Object.entries(headers).map(([name, value]) => ({ name, value }));

export function renderHar({ requests, startedAt, pageUrl, browser }: HarInput): { json: string; omitted: number } {
  const start = Date.parse(startedAt);
  const entries = requests.flatMap((r) => {
    const p = r.phases;
    if (!p || p.send === null || p.wait === null || p.receive === null || r.status === null || !URL.canParse(r.url)) {
      return [];
    }
    const { queued, dns, connect, tls, send, wait, receive } = p;
    // HAR counts TLS inside connect; -1 means "does not apply".
    const timings = {
      blocked: queued ?? -1,
      dns: dns ?? -1,
      connect: connect === null ? -1 : connect + (tls ?? 0),
      ssl: tls ?? -1,
      send,
      wait,
      receive,
    };
    const { ssl: _, ...counted } = timings;
    return {
      pageref: "page_1",
      startedDateTime: new Date(start + r.startMs).toISOString(),
      time: Object.values(counted).reduce((n, v) => n + Math.max(0, v), 0),
      request: {
        method: r.method,
        url: r.url,
        httpVersion: r.protocol ?? "unknown",
        cookies: [],
        headers: headerList(r.requestHeaders),
        queryString: [...new URL(r.url).searchParams].map(([name, value]) => ({ name, value })),
        headersSize: -1,
        bodySize: -1,
      },
      response: {
        status: r.status,
        statusText: "",
        httpVersion: r.protocol ?? "unknown",
        cookies: [],
        headers: headerList(r.responseHeaders),
        content: { size: r.decodedBytes ?? 0, mimeType: r.mimeType ?? "x-unknown" },
        redirectURL: "",
        headersSize: -1,
        bodySize: -1,
        _transferSize: r.encodedBytes,
      },
      cache: {},
      timings,
    };
  });
  const omitted = requests.length - entries.length;
  const har = {
    log: {
      version: "1.2",
      creator: { name: "Lagball", version: "1" },
      browser: { name: browser.product, version: browser.version },
      pages: [{ startedDateTime: startedAt, id: "page_1", title: pageUrl, pageTimings: {} }],
      entries,
      comment: `Sanitized: only caching and delivery headers, no cookies or bodies. ${omitted} request(s) without complete timing data were left out.`,
    },
  };
  return { json: JSON.stringify(har, null, 2), omitted };
}
