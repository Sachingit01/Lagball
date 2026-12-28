import type { CallNode, CpuView } from "@pulse/contracts";
import { useRef, useState } from "react";
import { call } from "../api.ts";
import { useStore } from "../store.ts";
import { Canvas, ms, Panel, SessionData } from "../ui.tsx";

const where = (url: string, line: number) => (url ? `${url}:${line + 1}` : "native or engine code");

/** One level of the call tree; children render only when expanded. */
function Node({ node, total }: { node: CallNode; total: number }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button
        type="button"
        className="border-0 bg-transparent p-0"
        aria-expanded={node.children.length ? open : undefined}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">{node.children.length ? (open ? "▾ " : "▸ ") : "· "}</span>
        <span className="mono">
          {ms(node.totalMs)} ({((node.totalMs / total) * 100).toFixed(1)}%) {node.name}
        </span>
        <span className="text-(--muted)"> {node.url && where(node.url, node.line)}</span>
      </button>
      {open && (
        <ul className="m-0 list-none pl-4">
          {node.children.map((child) => (
            <Node key={`${child.name}${child.url}${child.line}`} node={child} total={total} />
          ))}
        </ul>
      )}
    </li>
  );
}

const ROW = 18;

interface Bar {
  node: CallNode;
  x: number;
  width: number;
  depth: number;
}

/** Bars narrower than a pixel are skipped together with their subtree, which cannot be wider. */
function layout(nodes: readonly CallNode[], x: number, perMs: number, depth: number, out: Bar[]): number {
  let deepest = depth;
  let at = x;
  for (const node of nodes) {
    const width = node.totalMs * perMs;
    if (width >= 1) {
      out.push({ node, x: at, width, depth });
      deepest = Math.max(deepest, layout(node.children, at, perMs, depth + 1, out));
    }
    at += width;
  }
  return deepest;
}

const treeDepth = (nodes: readonly CallNode[]): number =>
  nodes.reduce((max, n) => Math.max(max, 1 + treeDepth(n.children)), 0);

/** Aggregated stacks: width is total time, not chronology. The timeline holds the chronological flame chart. */
function FlameGraph({ cpu }: { cpu: CpuView }) {
  const bars = useRef<Bar[]>([]);
  const [hover, setHover] = useState(
    "Point at a bar for details. The call tree and bottom-up table give the same data.",
  );
  const find = (e: React.MouseEvent) =>
    bars.current.find(
      (b) =>
        e.nativeEvent.offsetX >= b.x &&
        e.nativeEvent.offsetX < b.x + b.width &&
        Math.floor(e.nativeEvent.offsetY / ROW) === b.depth,
    );
  return (
    <div className="px-3">
      <p className="mono" aria-live="polite">
        {hover}
      </p>
      <Canvas
        height={Math.max(1, treeDepth(cpu.tree)) * ROW}
        label="Aggregated flame graph of sampled stacks"
        onMouseMove={(e) => {
          const bar = find(e);
          if (bar) setHover(`${bar.node.name}: ${ms(bar.node.totalMs)} total, ${ms(bar.node.selfMs)} self`);
        }}
        draw={(context, width, _height, color) => {
          const total = cpu.tree.reduce((sum, n) => sum + n.totalMs, 0) || 1;
          bars.current = [];
          layout(cpu.tree, 0, width / total, 0, bars.current);
          for (const bar of bars.current) {
            context.fillStyle = color(bar.depth % 2 ? "scripting" : "warning");
            context.fillRect(bar.x, bar.depth * ROW, bar.width - 1, ROW - 1);
            if (bar.width > 40) {
              context.fillStyle = color("base");
              context.fillText(bar.node.name, bar.x + 3, bar.depth * ROW + ROW / 2, bar.width - 6);
            }
          }
        }}
      />
    </div>
  );
}

function Views({ cpu }: { cpu: CpuView }) {
  const { selection, select } = useStore();
  const [tab, setTab] = useState<"bottom-up" | "tree" | "graph">("bottom-up");
  const [search, setSearch] = useState("");
  const needle = search.toLowerCase();
  const rows = cpu.functions.filter((f) => !needle || `${f.name} ${f.url}`.toLowerCase().includes(needle));
  const chosen = cpu.functions.find((f) => f.key === selection.functionKey);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-3 py-1">
        <button type="button" aria-pressed={tab === "bottom-up"} onClick={() => setTab("bottom-up")}>
          Bottom-up
        </button>
        <button type="button" aria-pressed={tab === "tree"} onClick={() => setTab("tree")}>
          Call tree
        </button>
        <button type="button" aria-pressed={tab === "graph"} onClick={() => setTab("graph")}>
          Flame graph
        </button>
        {tab === "bottom-up" && (
          <input
            type="search"
            aria-label="Search functions"
            placeholder="Search function or script"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        <span className="mono">
          {cpu.sampleCount} samples · {ms(cpu.sampledMs)} non-idle
        </span>
      </div>
      {tab === "graph" ? (
        <FlameGraph cpu={cpu} />
      ) : tab === "tree" ? (
        <ul className="m-0 list-none px-3">
          {cpu.tree.map((node) => (
            <Node key={`${node.name}${node.url}${node.line}`} node={node} total={cpu.sampledMs || 1} />
          ))}
        </ul>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Self</th>
              <th>Total</th>
              <th>Function</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 200).map((f) => (
              <tr key={f.key}>
                <td className="mono">{ms(f.selfMs)}</td>
                <td className="mono">{ms(f.totalMs)}</td>
                <td>
                  <button
                    type="button"
                    className="mono"
                    aria-pressed={f.key === selection.functionKey}
                    onClick={() => select({ functionKey: f.key })}
                  >
                    {f.name}
                  </button>
                </td>
                <td className="mono break-all">{where(f.url, f.line)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {chosen && (
        <div className="border-t border-(--line) p-3">
          <strong className="mono">{chosen.name}</strong> at{" "}
          <span className="mono">{where(chosen.url, chosen.line)}</span>, column {chosen.column + 1}. Self time by
          caller:
          <ul>
            {chosen.callers.map((c) => (
              <li key={c.name} className="mono">
                {c.name}: {ms(c.selfMs)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="px-3 text-(--muted)">
        Sampled estimate (200 µs interval), page main thread only. Self time excludes native callees. Minified code is
        shown as recorded; source maps are not applied.
      </p>
    </>
  );
}

export function Cpu() {
  const range = useStore((s) => s.selection.range);
  return (
    <Panel
      title="CPU profile"
      actions={
        range && (
          <span className="mono">
            Limited to {ms(range[0])} to {ms(range[1])}
          </span>
        )
      }
    >
      <SessionData
        empty="This session has no CPU profile. Record in CPU mode."
        deps={range?.join("-") ?? ""}
        load={(sessionId) => call("cpu.query", { sessionId, ...(range ? { fromMs: range[0], toMs: range[1] } : {}) })}
      >
        {(cpu) => <Views cpu={cpu} />}
      </SessionData>
    </Panel>
  );
}
