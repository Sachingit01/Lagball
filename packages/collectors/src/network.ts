import type { CDPSession } from "playwright";
import { createNetworkModel } from "./network-model.ts";

export function createNetworkCollector(cdp: CDPSession, limit?: number) {
  const model = createNetworkModel(limit);
  let recording = false;
  const on = <T>(event: string, handle: (e: T) => void) => {
    const listen = (e: T) => {
      if (recording) handle(e);
    };
    cdp.on(event as never, listen as never);
  };
  on("Network.requestWillBeSent", model.willBeSent);
  on("Network.responseReceived", model.response);
  on("Network.responseReceivedExtraInfo", model.responseExtra);
  on("Network.requestServedFromCache", (e: { requestId: string }) => model.servedFromCache(e.requestId));
  on("Network.resourceChangedPriority", (e: { requestId: string; newPriority: string }) =>
    model.priorityChanged(e.requestId, e.newPriority),
  );
  on("Network.dataReceived", model.data);
  on("Network.loadingFinished", model.finished);
  on("Network.loadingFailed", model.failed);
  return {
    begin(): void {
      recording = true;
    },
    end(): void {
      recording = false;
    },
    model,
  };
}
