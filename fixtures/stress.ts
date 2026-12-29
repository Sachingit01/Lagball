// GENERATED STRESS DATA for benchmarks. Not a recording of anything.
import type { NetworkRequest } from "@lagball/contracts";

export function stressTrace(events: number): string {
  const meta = { ph: "M", name: "thread_name", pid: 1, tid: 1, ts: 0, args: { name: "CrRendererMain" } };
  const parts = [JSON.stringify(meta)];
  const names = ["FunctionCall", "Layout", "Paint", "UpdateLayoutTree", "TimerFire"];
  for (let i = 0; i < events; i++) {
    const task = i % 10 === 0;
    parts.push(
      JSON.stringify({
        ph: "X",
        name: task ? "RunTask" : names[i % names.length],
        cat: "devtools.timeline,disabled-by-default-devtools.timeline",
        pid: 1,
        tid: 1,
        ts: Math.floor(i / 10) * 1000 + (i % 10) * 90,
        dur: task ? 950 : 80,
        args: { data: { stressPadding: "x".repeat(60) } },
      }),
    );
  }
  return `{"traceEvents":[${parts.join(",")}]}`;
}

export function stressRequests(count: number): NetworkRequest[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `stress-${i}:0`,
    requestId: `stress-${i}`,
    hop: 0,
    url: `https://stress.invalid/asset/${i}.js`,
    method: "GET",
    type: i % 3 ? "Script" : "Image",
    status: 200,
    protocol: "h2",
    mimeType: "text/javascript",
    priority: "Low",
    initiator: { type: "other", url: null, line: null },
    frameId: null,
    startMs: i,
    endMs: i + 25,
    state: "finished",
    errorText: null,
    cache: null,
    encodedBytes: 1000,
    decodedBytes: 3000,
    connectionReused: true,
    phases: { queued: 1, dns: null, connect: null, tls: null, send: 1, wait: 20, receive: 3 },
    requestHeaders: {},
    responseHeaders: {},
  }));
}

/** A generated tree of objects in V8's heap snapshot format, eight children per object. As in V8, the root has no size. */
export function stressHeap(count: number): string {
  const nodes: number[] = [];
  const edges: number[] = [];
  for (let i = 0; i < count; i++) {
    const first = i * 8 + 1;
    const children = Math.max(0, Math.min(8, count - first));
    nodes.push(1, (i % 200) + 1, i * 2 + 1, i ? 32 : 0, children, 0, 0);
    for (let c = 0; c < children; c++) edges.push(1, 0, (first + c) * 7);
  }
  return JSON.stringify({
    snapshot: {
      meta: {
        node_fields: ["type", "name", "id", "self_size", "edge_count", "trace_node_id", "detachedness"],
        node_types: [["hidden", "object"], "string", "number", "number", "number", "number", "number"],
        edge_fields: ["type", "name_or_index", "to_node"],
        edge_types: [["element", "property", "weak"], "string_or_number", "node"],
      },
      node_count: count,
      edge_count: edges.length / 3,
    },
    nodes,
    edges,
    strings: ["", ...Array.from({ length: 200 }, (_, i) => `Stress${i}`)],
  });
}
