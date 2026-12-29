// Typed DevTools Protocol calls whose failures carry a readable reason.
import { LagballError } from "@lagball/contracts";
import type { CDPSession } from "playwright";

export type Send = CDPSession["send"];
export type On = CDPSession["on"];
export interface Wire {
  readonly send: Send;
  readonly on: On;
}

export function wireOf(cdp: CDPSession): Wire {
  const send = (async (method: Parameters<Send>[0], params: Parameters<Send>[1]) => {
    try {
      return await cdp.send(method, params);
    } catch (error) {
      const text = (error as Error).message.split("\n")[0] ?? "";
      throw new LagballError("browser", text.replace(/^cdpSession\.send: (Protocol error \([\w.]+\): )?/, ""));
    }
  }) as Send;
  return { send, on: cdp.on.bind(cdp) as On };
}
