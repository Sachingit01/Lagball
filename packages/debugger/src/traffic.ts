// Live requests with full headers and bodies. Recordings keep a reduced version of the same rows.
import { createNetworkCollector } from "@lagball/collectors";
import { LagballError, type NetworkRequest, type RequestDetails } from "@lagball/contracts";
import type { CDPSession } from "playwright";
import type { Wire } from "./protocol.ts";

const MAX_ROWS = 5_000;
const MAX_BODY = 1_000_000;

interface Raw {
  url: string;
  requestHeaders: Record<string, string>;
  responseHeaders: Record<string, string>;
  mimeType: string;
  hasPostData: boolean;
}

export function createTraffic(cdp: CDPSession, { send, on }: Wire, startSeconds: number, changed: () => void) {
  const { model, begin } = createNetworkCollector(cdp, MAX_ROWS);
  const raw = new Map<string, Raw>();
  // The header events of the network process can arrive before the request itself.
  const early = new Map<string, Record<string, string>>();
  begin();

  on("Network.requestWillBeSent", ({ requestId, request }) => {
    if (raw.size >= MAX_ROWS && !raw.has(requestId)) return;
    raw.set(requestId, {
      url: request.url,
      requestHeaders: early.get(requestId) ?? request.headers,
      responseHeaders: {},
      mimeType: "",
      hasPostData: request.hasPostData ?? false,
    });
    early.delete(requestId);
    changed();
  });
  on("Network.requestWillBeSentExtraInfo", ({ requestId, headers }) => {
    const entry = raw.get(requestId);
    if (entry) entry.requestHeaders = headers;
    else if (early.size < MAX_ROWS) early.set(requestId, headers);
  });
  on("Network.responseReceived", ({ requestId, response }) => {
    const entry = raw.get(requestId);
    if (!entry) return;
    entry.mimeType = response.mimeType;
    if (!Object.keys(entry.responseHeaders).length) entry.responseHeaders = response.headers;
    changed();
  });
  // These are the headers as sent, including cookies, which the page itself cannot see.
  on("Network.responseReceivedExtraInfo", ({ requestId, headers }) => {
    const entry = raw.get(requestId);
    if (entry) entry.responseHeaders = headers;
  });
  on("Network.loadingFinished", changed);
  on("Network.loadingFailed", changed);

  async function bodyOf(requestId: string, mimeType: string): Promise<NonNullable<RequestDetails["body"]>> {
    const { body, base64Encoded } = await send("Network.getResponseBody", { requestId });
    return {
      text: body.slice(0, MAX_BODY),
      base64: base64Encoded,
      mimeType,
      bytes: Buffer.byteLength(body, base64Encoded ? "base64" : "utf8"),
      truncated: body.length > MAX_BODY,
    };
  }

  return {
    counts: () => model.counts(),
    list: (): NetworkRequest[] => model.snapshot(startSeconds),
    clear(): void {
      model.clear();
      raw.clear();
      early.clear();
      changed();
    },
    async get(requestId: string): Promise<RequestDetails> {
      const entry = raw.get(requestId);
      if (!entry) throw new LagballError("not_found", "This request is no longer in the list");
      const { url, requestHeaders, responseHeaders, mimeType, hasPostData } = entry;
      const reason = (error: Error) => error.message;
      const postData = hasPostData
        ? await send("Network.getRequestPostData", { requestId }).then(
            (r) => r.postData.slice(0, MAX_BODY),
            (error: Error) => `(Chrome cannot return the sent data: ${error.message})`,
          )
        : null;
      const body = await bodyOf(requestId, mimeType).catch(reason);
      return {
        url,
        requestHeaders,
        responseHeaders,
        postData,
        ...(typeof body === "string" ? { body: null, bodyError: body } : { body, bodyError: null }),
      };
    },
  };
}
