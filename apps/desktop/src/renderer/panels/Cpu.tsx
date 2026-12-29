import type { CallNode, CpuView } from "@lagball/contracts";
import { useRef, useState } from "react";
import { call } from "../api.ts";
import { FixWithAi } from "../shell/AiFix.tsx";
import { useStore } from "../store.ts";
import { Canvas, ms, Panel, SessionData } from "../ui.tsx";
import { Bar, Segmented, Stat, Stats } from "../viz.tsx";

const where = (url: string, line: number) => (url ? `${url}:${line + 1}` : "native or engine code");

/** One level of the call tree; children render only when expanded. */
function Node({ node, total }: { node: CallNode; total: number }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button
        type="button"
        className="link w-full justify-start! py-0.5!"
        aria-expanded={node.children.length ? open : undefined}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true" className="w-3 text-(--muted)">
          {node.children.length ? (open ? "▾" : "▸") : ""}
        </span>
        <span aria-hidden="true" className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-(--line)">
          <span
            className="block h-full rounded-full bg-(--scripting)"
            style={{ width: `${Math.min(1, node.totalMs / total) * 100}%` }}
          />
        </span>
        <span className="mono">
          {node.name} {ms(node.totalMs)} ({((node.totalMs / total) * 100).toFixed(1)}%)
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

const ROW = 21;

interface Block {
  node: CallNode;
  x: number;
  width: number;
  depth: number;
}

/** Bars narrower than a pixel are skipped together with their subtree, which cannot be wider. */
function layout(nodes: readonly CallNode[], x: number, perMs: number, depth: number, out: Block[]): number {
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
  const bars = useRef<Block[]>([]);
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
            context.beginPath();
            context.roundRect(bar.x, bar.depth * ROW, Math.max(1, bar.width - 1), ROW - 2, Math.min(3, bar.width / 3));
            context.fill();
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
  const longest = Math.max(0, ...cpu.functions.map((f) => f.selfMs));
  // Entries without a URL, such as "(program)", are the browser itself.
  const first = cpu.functions
    .filter((f) => f.url)
    .reduce<CpuView["functions"][number] | null>((a, b) => (!a || b.selfMs > a.selfMs ? b : a), null);
  const needle = search.toLowerCase();
  const rows = cpu.functions.filter((f) => !needle || `${f.name} ${f.url}`.toLowerCase().includes(needle));
  const chosen = cpu.functions.find((f) => f.key === selection.functionKey);
  return (
    <>
      {first && (
        <Stats>
          <Stat
            label="Most time in one function of the page"
            value={<span className="mono text-[15px]!">{first.name}</span>}
            hint={`${ms(first.selfMs)} of its own, ${Math.round((first.selfMs / (cpu.sampledMs || 1)) * 100)}% of the sampled time`}
          />
          <Stat label="Sampled time without idle" value={ms(cpu.sampledMs)} hint={`${cpu.sampleCount} samples`} />
        </Stats>
      )}
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4 pb-2">
        <Segmented
          label="How to show the profile"
          value={tab}
          options={[
            ["bottom-up", "Bottom-up"],
            ["tree", "Call tree"],
            ["graph", "Flame graph"],
          ]}
          onChange={setTab}
        />
        {tab === "bottom-up" && (
          <input
            type="search"
            aria-label="Search functions"
            placeholder="Search function or script"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
      </div>
      {tab === "graph" ? (
        <FlameGraph cpu={cpu} />
      ) : tab === "tree" ? (
        <ul className="m-0 list-none px-4">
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
              <tr key={f.key} aria-selected={f.key === selection.functionKey}>
                <td>
                  <Bar value={f.selfMs} max={longest} token="scripting">
                    {ms(f.selfMs)}
                  </Bar>
                </td>
                <td>{ms(f.totalMs)}</td>
                <td>
                  <button
                    type="button"
                    className="link mono"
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
      view="cpu"
      title="CPU profile"
      actions={
        <>
          {range && (
            <span className="mono">
              Limited to {ms(range[0])} to {ms(range[1])}
            </span>
          )}
          <FixWithAi view="cpu" />
        </>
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
