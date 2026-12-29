import { describe, expect, test } from "vitest";
import { diffHeaps, groupTotals, heapObjects, heapPath, heapView, indexHeap, leakSuspects } from "./heap.ts";

interface Node {
  readonly name: string;
  readonly size: number;
  readonly to: readonly number[];
  readonly weak?: readonly number[];
  readonly detached?: boolean;
}
/** Builds a snapshot in V8's format from a small graph. Node ids are 1, 3, 5, ... as in V8. */
function snapshot(graph: readonly Node[], change: Record<string, unknown> = {}): string {
  const strings = ["", ...graph.map((n) => n.name)];
  const edges = graph.flatMap((n) => [
    ...n.to.flatMap((to) => [1, 1, to * 7]),
    ...(n.weak ?? []).flatMap((to) => [2, 1, to * 7]),
  ]);
  return JSON.stringify({
    snapshot: {
      meta: {
        node_fields: ["type", "name", "id", "self_size", "edge_count", "trace_node_id", "detachedness"],
        node_types: [["hidden", "object"], "string", "number", "number", "number", "number", "number"],
        edge_fields: ["type", "name_or_index", "to_node"],
        edge_types: [["element", "property", "weak"], "string_or_number", "node"],
      },
      node_count: graph.length,
      edge_count: edges.length / 3,
    },
    nodes: graph.flatMap((n, i) => {
      const count = n.to.length + (n.weak?.length ?? 0);
      return [1, i + 1, i * 2 + 1, n.size, count, 0, n.detached ? 2 : 0];
    }),
    edges,
    strings,
    ...change,
  });
}

// root -> A -> (B, C) -> D -> E; D is shared by B and C, so A dominates it. F hangs only on a weak edge.
const graph: Node[] = [
  { name: "root", size: 0, to: [1] },
  { name: "A", size: 1, to: [2, 3] },
  { name: "B", size: 10, to: [4] },
  { name: "C", size: 100, to: [4], weak: [6] },
  { name: "D", size: 1000, to: [5, 2] },
  { name: "E", size: 10_000, to: [], detached: true },
  { name: "F", size: 5, to: [] },
];

describe("heap snapshots", () => {
  test("retained sizes follow the dominator tree, also with shared objects and a cycle", () => {
    const heap = indexHeap(snapshot(graph));
    const retained = Object.fromEntries(
      heapView(heap, "h", 1).groups.map((g) => [g.constructorName, g.largestRetainedBytes]),
    );
    expect(retained).toEqual({ A: 11_111, B: 10, C: 100, D: 11_000, E: 10_000, F: 5 });
    expect(heapView(heap, "h", 1).detached.map((o) => o.name)).toEqual(["E"]);
    expect(heapView(heap, "h", 1).totalBytes).toBe(11_116);
  });

  test("the retaining path is the shortest one from the root", () => {
    const heap = indexHeap(snapshot(graph));
    const [e] = heapObjects(heap, "E");
    expect(heapPath(heap, e?.id ?? 0).map((p) => p.object.name)).toEqual(["A", "B", "D", "E"]);
    expect(heapPath(heap, heapObjects(heap, "F")[0]?.id ?? 0)).toEqual([]); // only weakly held
    expect(() => heapPath(heap, 999)).toThrow("not in this snapshot");
  });

  test("a comparison counts growth and new objects", () => {
    const more = [...graph, { name: "E", size: 20, to: [] }];
    const diff = diffHeaps(indexHeap(snapshot(graph)), indexHeap(snapshot(more)));
    expect(diff).toEqual({
      bytes: 20,
      groups: [{ constructorName: "E", countDelta: 1, bytesDelta: 20, newObjects: 1 }],
    });
  });

  test("a suspected leak grows between all of at least three snapshots", () => {
    const totals = (...names: string[]) =>
      groupTotals(indexHeap(snapshot([...graph, ...names.map((name) => ({ name, size: 10, to: [] }))])));
    const grown = [
      totals("Leak", "Cache"),
      totals("Leak", "Leak", "Cache", "Cache"),
      totals("Leak", "Leak", "Leak", "Cache", "Cache"),
    ];
    expect(leakSuspects(grown)).toEqual([{ constructorName: "Leak", counts: [1, 2, 3], bytesDelta: 20 }]);
    expect(leakSuspects(grown.slice(0, 2))).toEqual([]);
  });

  test.each([
    ["not JSON", "{"],
    ["no header", "{}"],
    ["empty", snapshot([])],
    ["missing nodes", snapshot(graph, { nodes: undefined })],
    ["wrong counts", snapshot(graph, { nodes: [1, 2, 3] })],
    ["an edge outside the graph", snapshot([{ name: "root", size: 0, to: [40] }])],
    ["a name outside the table", snapshot(graph, { strings: [] })],
  ])("refuses %s", (_name, json) => {
    expect(() => indexHeap(json)).toThrow();
  });
});
