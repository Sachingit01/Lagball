import { describe, expect, test } from "vitest";
import { createNetworkModel, phasesOf, type Timing } from "./network-model.ts";

const timing = (over: Partial<Timing> = {}): Timing => ({
  requestTime: 10.005,
  dnsStart: 1,
  dnsEnd: 3,
  connectStart: 3,
  connectEnd: 13,
  sslStart: 6,
  sslEnd: 13,
  sendStart: 13,
  sendEnd: 14,
  receiveHeadersEnd: 34,
  ...over,
});
const sent = (requestId: string, url: string, timestamp: number) => ({
  requestId,
  timestamp,
  request: { url, method: "GET", headers: { Cookie: "s=1", "If-None-Match": "x" } },
  initiator: { type: "other" },
});
const response = { url: "u", status: 200, mimeType: "text/html", connectionReused: false, headers: {} };

describe("network model", () => {
  test("phase arithmetic separates TLS from connect", () => {
    const phases = phasesOf(timing(), 10, 10.055);
    const expected = { queued: 6, dns: 2, connect: 3, tls: 7, send: 1, wait: 20, receive: 16 };
    for (const [name, value] of Object.entries(expected))
      expect(phases[name as keyof typeof phases]).toBeCloseTo(value);
  });

  test("unreported or impossible phases are null", () => {
    const phases = phasesOf(timing({ dnsStart: -1, dnsEnd: -1, connectStart: -1, sslStart: -1 }), 10, 10.01);
    expect([phases.dns, phases.connect, phases.tls, phases.receive]).toEqual([null, null, null, null]);
  });

  test("redirects become separate hops and secrets are not kept", () => {
    const model = createNetworkModel();
    model.willBeSent(sent("1", "http://a.test/?token=abc", 1));
    model.willBeSent({ ...sent("1", "http://a.test/next", 1.1), redirectResponse: { ...response, status: 302 } });
    model.response({ requestId: "1", type: "Document", response });
    model.finished({ requestId: "1", timestamp: 1.2, encodedDataLength: 50 });
    model.finished({ requestId: "unknown", timestamp: 2, encodedDataLength: 1 });
    const [first, second] = model.snapshot(1);
    expect(first).toMatchObject({ id: "1:0", status: 302, state: "redirected" });
    expect(second).toMatchObject({ id: "1:1", status: 200, state: "finished", encodedBytes: 50 });
    expect(first?.url).toContain("token=REDACTED");
    expect(first?.requestHeaders).toEqual({ "if-none-match": "x" });
  });

  test("304 extra info before the response marks revalidation; unfinished stays pending", () => {
    const model = createNetworkModel();
    model.willBeSent(sent("2", "http://a.test/", 1));
    model.responseExtra({ requestId: "2", statusCode: 304 });
    model.response({ requestId: "2", type: "Document", response });
    expect(model.snapshot(1)[0]).toMatchObject({ cache: "revalidated", state: "pending", endMs: null });
  });

  test("a bounded model counts what it drops", () => {
    const model = createNetworkModel(1);
    model.willBeSent(sent("1", "http://a.test/", 1));
    model.willBeSent(sent("2", "http://a.test/", 1));
    expect(model.counts()).toEqual({ requests: 1, failed: 0, dropped: 1 });
  });
});
