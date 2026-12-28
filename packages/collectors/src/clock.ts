// The recording timeline is CDP monotonic time (also used by trace and CPU profile timestamps).
import type { CDPSession } from "playwright";

export async function monotonicSeconds(cdp: CDPSession) {
  const before = process.hrtime.bigint();
  const { metrics } = await cdp.send("Performance.getMetrics");
  const uncertaintySec = Number(process.hrtime.bigint() - before) / 2e9;
  const values = new Map(metrics.map((m) => [m.name, m.value]));
  const timestamp = values.get("Timestamp");
  if (timestamp === undefined) throw new Error("Performance.getMetrics returned no Timestamp");
  return { seconds: timestamp, uncertaintySec, values };
}
