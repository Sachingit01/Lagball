// The recording timeline is CDP monotonic time (also used by trace and CPU profile timestamps).
import type { CDPSession } from "playwright";

export async function monotonicSeconds(cdp: CDPSession) {
  const { metrics } = await cdp.send("Performance.getMetrics");
  const values = new Map(metrics.map((m) => [m.name, m.value]));
  const timestamp = values.get("Timestamp");
  if (timestamp === undefined) throw new Error("Performance.getMetrics returned no Timestamp");
  return { seconds: timestamp, values };
}
