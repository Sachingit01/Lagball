// V8 heap snapshot analysis: groups, dominators, retained sizes and retaining paths.
import {
  type AllocationSite,
  type HeapDiff,
  type HeapObject,
  type HeapView,
  LagballError,
  type LeakSuspect,
  redactUrl,
} from "@lagball/contracts";
import { z } from "zod";

const Shape = z.object({
  snapshot: z.object({
    meta: z.object({
      node_fields: z.array(z.string()),
      node_types: z.array(z.unknown()),
      edge_fields: z.array(z.string()),
      edge_types: z.array(z.unknown()),
    }),
    node_count: z.number().int().nonnegative(),
    edge_count: z.number().int().nonnegative(),
  }),
});

const NONE = -1;

export interface HeapIndex {
  readonly count: number;
  readonly edgeCount: number;
  readonly ids: Float64Array;
  readonly shallow: Float64Array;
  readonly retained: Float64Array;
  readonly detached: Uint8Array;
  /** Previous node and edge on the shortest path from the root. */
  readonly parent: Int32Array;
  readonly parentEdge: Int32Array;
  readonly typeOf: (node: number) => string;
  readonly nameOf: (node: number) => string;
  readonly edgeName: (edge: number) => string;
  readonly groupOf: (node: number) => string;
}

const invalid = (why: string) => new LagballError("invalid_input", `Not a usable heap snapshot: ${why}`);

/** Time O((n + e) * small constant) in practice; memory about 10 numbers per node and edge. */
export function indexHeap(json: string): HeapIndex {
  let raw: { snapshot: z.infer<typeof Shape>["snapshot"]; nodes: number[]; edges: number[]; strings: string[] };
  try {
    raw = JSON.parse(json);
  } catch (cause) {
    throw new LagballError("invalid_input", "Heap snapshot is not valid JSON (truncated?)", { cause });
  }
  const shape = Shape.safeParse(raw);
  if (!shape.success) throw invalid("the header is missing or malformed");
  const { nodes, edges, strings } = raw;
  if (![nodes, edges, strings].every(Array.isArray)) throw invalid("nodes, edges or strings are missing");
  const { meta, node_count: count, edge_count: edgeCount } = shape.data.snapshot;

  const field = (fields: string[], name: string) => {
    const at = fields.indexOf(name);
    if (at < 0) throw invalid(`field ${name} is missing`);
    return at;
  };
  const nodeSize = meta.node_fields.length;
  const edgeSize = meta.edge_fields.length;
  if (nodes.length !== count * nodeSize || edges.length !== edgeCount * edgeSize) throw invalid("counts do not match");
  if (count === 0) throw invalid("it is empty");
  const at = {
    type: field(meta.node_fields, "type"),
    name: field(meta.node_fields, "name"),
    id: field(meta.node_fields, "id"),
    size: field(meta.node_fields, "self_size"),
    edges: field(meta.node_fields, "edge_count"),
    detached: meta.node_fields.indexOf("detachedness"),
    edgeType: field(meta.edge_fields, "type"),
    edgeName: field(meta.edge_fields, "name_or_index"),
    to: field(meta.edge_fields, "to_node"),
  };
  const enumOf = (types: unknown[], index: number): string[] => {
    const list = types[index];
    if (!Array.isArray(list)) throw invalid("type names are missing");
    return list as string[];
  };
  const nodeTypes = enumOf(meta.node_types, at.type);
  const edgeTypes = enumOf(meta.edge_types, at.edgeType);

  const ids = new Float64Array(count);
  const shallow = new Float64Array(count);
  const detached = new Uint8Array(count);
  const firstEdge = new Int32Array(count + 1);
  for (let n = 0; n < count; n++) {
    const base = n * nodeSize;
    ids[n] = nodes[base + at.id] as number;
    shallow[n] = nodes[base + at.size] as number;
    detached[n] = at.detached >= 0 && nodes[base + at.detached] === 2 ? 1 : 0;
    firstEdge[n + 1] = (firstEdge[n] as number) + (nodes[base + at.edges] as number);
    if (strings[nodes[base + at.name] as number] === undefined) throw invalid("a node name is out of range");
  }
  if (firstEdge[count] !== edgeCount) throw invalid("edge counts do not add up");

  // Weak references do not keep an object alive, so they are left out of every walk.
  const weak = edgeTypes.indexOf("weak");
  const target = new Int32Array(edgeCount);
  for (let e = 0; e < edgeCount; e++) {
    const offset = edges[e * edgeSize + at.to] as number;
    if (!Number.isInteger(offset) || offset % nodeSize !== 0 || offset < 0 || offset >= nodes.length) {
      throw invalid("an edge points outside the snapshot");
    }
    target[e] = edges[e * edgeSize + at.edgeType] === weak ? NONE : offset / nodeSize;
  }

  const { order, position } = postOrder(count, firstEdge, target);
  const dominator = dominators(count, firstEdge, target, order, position);
  const retained = Float64Array.from(shallow);
  // Post order visits a node before its dominator, so one pass adds every subtree.
  for (const n of order)
    if (n !== 0)
      retained[dominator[n] as number] = (retained[dominator[n] as number] as number) + (retained[n] as number);
  const { parent, parentEdge } = shortestPaths(count, firstEdge, target);

  const typeOf = (n: number) => nodeTypes[nodes[n * nodeSize + at.type] as number] ?? "unknown";
  const nameOf = (n: number) => (strings[nodes[n * nodeSize + at.name] as number] ?? "").slice(0, 200);
  return {
    count,
    edgeCount,
    ids,
    shallow,
    retained,
    detached,
    parent,
    parentEdge,
    typeOf,
    nameOf,
    edgeName(e) {
      const type = edgeTypes[edges[e * edgeSize + at.edgeType] as number];
      const value = edges[e * edgeSize + at.edgeName] as number;
      return type === "element" || type === "hidden" ? `[${value}]` : (strings[value] ?? "?").slice(0, 200);
    },
    groupOf(n) {
      const type = typeOf(n);
      return type === "object" || type === "native" ? nameOf(n) || `(${type})` : `(${type})`;
    },
  };
}

function postOrder(count: number, firstEdge: Int32Array, target: Int32Array) {
  const order: number[] = [];
  const position = new Int32Array(count).fill(NONE);
  const next = Int32Array.from(firstEdge.subarray(0, count));
  const seen = new Uint8Array(count);
  const stack = [0];
  seen[0] = 1;
  while (stack.length) {
    const n = stack.at(-1) as number;
    const e = next[n] as number;
    if (e < (firstEdge[n + 1] as number)) {
      next[n] = e + 1;
      const to = target[e] as number;
      if (to !== NONE && !seen[to]) {
        seen[to] = 1;
        stack.push(to);
      }
    } else {
      stack.pop();
      position[n] = order.length;
      order.push(n);
    }
  }
  return { order, position };
}

/** Cooper, Harvey and Kennedy: "A Simple, Fast Dominance Algorithm". */
function dominators(
  count: number,
  firstEdge: Int32Array,
  target: Int32Array,
  order: readonly number[],
  position: Int32Array,
): Int32Array {
  // Predecessor lists in compressed form.
  const start = new Int32Array(count + 1);
  for (const to of target) if (to !== NONE) start[to + 1] = (start[to + 1] as number) + 1;
  for (let n = 0; n < count; n++) start[n + 1] = (start[n + 1] as number) + (start[n] as number);
  const fill = Int32Array.from(start.subarray(0, count));
  const from = new Int32Array(start[count] as number);
  for (let n = 0; n < count; n++) {
    for (let e = firstEdge[n] as number; e < (firstEdge[n + 1] as number); e++) {
      const to = target[e] as number;
      if (to === NONE) continue;
      from[fill[to] as number] = n;
      fill[to] = (fill[to] as number) + 1;
    }
  }
  const dominator = new Int32Array(count).fill(NONE);
  dominator[0] = 0;
  const meet = (a: number, b: number) => {
    let [x, y] = [a, b];
    while (x !== y) {
      while ((position[x] as number) < (position[y] as number)) x = dominator[x] as number;
      while ((position[y] as number) < (position[x] as number)) y = dominator[y] as number;
    }
    return x;
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = order.length - 2; i >= 0; i--) {
      const n = order[i] as number;
      let next = NONE;
      for (let p = start[n] as number; p < (start[n + 1] as number); p++) {
        const predecessor = from[p] as number;
        if (dominator[predecessor] === NONE) continue; // unreachable or not processed yet
        next = next === NONE ? predecessor : meet(predecessor, next);
      }
      if (dominator[n] !== next) {
        dominator[n] = next;
        changed = true;
      }
    }
  }
  return dominator;
}

function shortestPaths(count: number, firstEdge: Int32Array, target: Int32Array) {
  const parent = new Int32Array(count).fill(NONE);
  const parentEdge = new Int32Array(count).fill(NONE);
  const queue = [0];
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i] as number;
    for (let e = firstEdge[n] as number; e < (firstEdge[n + 1] as number); e++) {
      const to = target[e] as number;
      if (to === NONE || to === 0 || parent[to] !== NONE) continue;
      parent[to] = n;
      parentEdge[to] = e;
      queue.push(to);
    }
  }
  return { parent, parentEdge };
}

const describe = (heap: HeapIndex, n: number): HeapObject => ({
  id: heap.ids[n] as number,
  name: heap.nameOf(n) || `(${heap.typeOf(n)})`,
  type: heap.typeOf(n),
  shallowBytes: heap.shallow[n] as number,
  retainedBytes: heap.retained[n] as number,
  detached: heap.detached[n] === 1,
});
const byRetained = (a: HeapObject, b: HeapObject) => b.retainedBytes - a.retainedBytes;

function* nodesOf(heap: HeapIndex) {
  // Node 0 is the synthetic root.
  for (let n = 1; n < heap.count; n++) yield n;
}

export function heapView(heap: HeapIndex, name: string, fileBytes: number): HeapView {
  const groups = new Map<string, HeapView["groups"][number]>();
  const detached: HeapObject[] = [];
  let totalBytes = 0;
  for (const n of nodesOf(heap)) {
    const constructorName = heap.groupOf(n);
    const size = heap.shallow[n] as number;
    const kept = heap.retained[n] as number;
    totalBytes += size;
    let group = groups.get(constructorName);
    if (!group) {
      group = { constructorName, count: 0, shallowBytes: 0, largestRetainedBytes: -1, largestId: 0 };
      groups.set(constructorName, group);
    }
    group.count++;
    group.shallowBytes += size;
    if (kept > group.largestRetainedBytes) {
      group.largestRetainedBytes = kept;
      group.largestId = heap.ids[n] as number;
    }
    if (heap.detached[n]) detached.push(describe(heap, n));
  }
  return {
    name,
    fileBytes,
    nodes: heap.count,
    edges: heap.edgeCount,
    totalBytes,
    groups: [...groups.values()].sort((a, b) => b.largestRetainedBytes - a.largestRetainedBytes).slice(0, 2000),
    detached: detached.sort(byRetained).slice(0, 500),
  };
}

export function heapObjects(heap: HeapIndex, constructorName: string): HeapObject[] {
  const out: HeapObject[] = [];
  for (const n of nodesOf(heap)) if (heap.groupOf(n) === constructorName) out.push(describe(heap, n));
  return out.sort(byRetained).slice(0, 1000);
}

export function heapPath(heap: HeapIndex, objectId: number): { via: string; object: HeapObject }[] {
  let n = heap.ids.indexOf(objectId);
  if (n < 0) throw new LagballError("not_found", "Object is not in this snapshot");
  const out: { via: string; object: HeapObject }[] = [];
  while (n > 0 && heap.parent[n] !== NONE) {
    out.push({ via: heap.edgeName(heap.parentEdge[n] as number), object: describe(heap, n) });
    n = heap.parent[n] as number;
  }
  return out.reverse();
}

/** Object ids are stable only between snapshots of the same page, which is how Lagball takes them. */
export function diffHeaps(before: HeapIndex, after: HeapIndex): HeapDiff {
  const known = new Set(before.ids);
  const groups = new Map<string, HeapDiff["groups"][number]>();
  let bytes = 0;
  const add = (heap: HeapIndex, sign: 1 | -1) => {
    for (const n of nodesOf(heap)) {
      const constructorName = heap.groupOf(n);
      const group = groups.get(constructorName) ?? { constructorName, countDelta: 0, bytesDelta: 0, newObjects: 0 };
      const size = heap.shallow[n] as number;
      group.countDelta += sign;
      group.bytesDelta += sign * size;
      if (sign === 1 && !known.has(heap.ids[n] as number)) group.newObjects++;
      bytes += sign * size;
      groups.set(constructorName, group);
    }
  };
  add(before, -1);
  add(after, 1);
  return {
    bytes,
    groups: [...groups.values()]
      .filter((g) => g.countDelta !== 0 || g.bytesDelta !== 0)
      .sort((a, b) => b.bytesDelta - a.bytesDelta)
      .slice(0, 500),
  };
}

export type GroupTotals = ReadonlyMap<string, { readonly count: number; readonly bytes: number }>;

export function groupTotals(heap: HeapIndex): GroupTotals {
  const totals = new Map<string, { count: number; bytes: number }>();
  for (const n of nodesOf(heap)) {
    const total = totals.get(heap.groupOf(n)) ?? { count: 0, bytes: 0 };
    total.count++;
    total.bytes += heap.shallow[n] as number;
    totals.set(heap.groupOf(n), total);
  }
  return totals;
}

/** Growth must repeat between all snapshots: a single step is normal, because pages fill caches once. */
export function leakSuspects(snapshots: readonly GroupTotals[]): LeakSuspect[] {
  const [first, last] = [snapshots[0], snapshots.at(-1)];
  if (!first || !last || snapshots.length < 3) return [];
  return (
    [...last.keys()]
      // Names in parentheses are internals of the engine, such as strings and compiled code.
      .filter((name) => !name.startsWith("("))
      .map((constructorName) => ({
        constructorName,
        counts: snapshots.map((s) => s.get(constructorName)?.count ?? 0),
        bytesDelta: (last.get(constructorName)?.bytes ?? 0) - (first.get(constructorName)?.bytes ?? 0),
      }))
      .filter(({ counts }) => counts.every((count, i) => i === 0 || count > (counts[i - 1] ?? 0)))
      .sort((a, b) => b.bytesDelta - a.bytesDelta)
      .slice(0, 50)
  );
}

interface SamplingNode {
  readonly callFrame: { functionName: string; url: string; lineNumber: number };
  readonly selfSize: number;
  readonly children: readonly SamplingNode[];
}
export function allocationSites(json: string): AllocationSite[] {
  const { head } = JSON.parse(json) as { head: SamplingNode };
  const sites = new Map<string, AllocationSite>();
  const stack = [head];
  for (let node = stack.pop(); node; node = stack.pop()) {
    stack.push(...node.children);
    if (!node.selfSize) continue;
    const { functionName, url, lineNumber } = node.callFrame;
    const key = `${functionName}|${url}|${lineNumber}`;
    const site = sites.get(key) ?? {
      name: functionName || "(anonymous)",
      url: url ? redactUrl(url) : "",
      line: lineNumber,
      liveBytes: 0,
    };
    site.liveBytes += node.selfSize;
    sites.set(key, site);
  }
  return [...sites.values()].sort((a, b) => b.liveBytes - a.liveBytes).slice(0, 500);
}
