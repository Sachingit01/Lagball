// Sampled CPU profile aggregation: functions, call tree and chronological chart.
import { type CallNode, type CpuFunction, type CpuView, LagballError, redactUrl } from "@lagball/contracts";

export interface CpuProfile {
  readonly nodes: readonly {
    readonly id: number;
    readonly callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number };
    readonly children?: readonly number[];
  }[];
  readonly startTime: number;
  readonly endTime: number;
  readonly samples?: readonly number[];
  readonly timeDeltas?: readonly number[];
}

interface Frame {
  readonly key: string;
  readonly name: string;
  readonly url: string;
  readonly line: number;
  readonly column: number;
}
interface Sampled {
  readonly stack: readonly Frame[];
  readonly startMs: number;
  readonly durationMs: number;
}
interface Tree {
  frame: Frame;
  selfMs: number;
  totalMs: number;
  children: Map<string, Tree>;
}

const HIDDEN = new Set(["(root)", "(idle)"]);
const MAX_CHART = 20_000;

/** Samples in time order, each lasting until the next one. startSeconds is the recording start. */
export function decodeProfile(profile: CpuProfile, startSeconds: number): Sampled[] {
  const { samples = [], timeDeltas = [], nodes } = profile;
  if (samples.length !== timeDeltas.length) throw new LagballError("storage", "Malformed CPU profile");
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const parent = new Map(nodes.flatMap((n) => (n.children ?? []).map((child) => [child, n.id] as const)));
  const stacks = new Map<number, Frame[]>();
  const stackOf = (id: number): Frame[] => {
    const cached = stacks.get(id);
    if (cached) return cached;
    const node = byId.get(id);
    if (!node) throw new LagballError("storage", `CPU sample references unknown node ${id}`);
    const { functionName, url, lineNumber, columnNumber } = node.callFrame;
    const name = functionName || "(anonymous)";
    const safe = url ? redactUrl(url) : "";
    const above = parent.has(id) ? stackOf(parent.get(id) as number) : [];
    const frame = {
      key: `${name}|${safe}|${lineNumber}|${columnNumber}`,
      name,
      url: safe,
      line: lineNumber,
      column: columnNumber,
    };
    const stack = HIDDEN.has(name) ? above : [...above, frame];
    stacks.set(id, stack);
    return stack;
  };

  // V8 can emit negative deltas, so order by absolute timestamp before weighting.
  let at = profile.startTime;
  const timed = samples.map((id, i) => {
    at += timeDeltas[i] ?? 0;
    return { id, at };
  });
  timed.sort((a, b) => a.at - b.at);
  const origin = startSeconds * 1e6;
  return timed.map((sample, i) => ({
    stack: stackOf(sample.id),
    startMs: (sample.at - origin) / 1000,
    durationMs: Math.max(0, (timed[i + 1]?.at ?? profile.endTime) - sample.at) / 1000,
  }));
}

function toNodes(level: Map<string, Tree>): CallNode[] {
  return [...level.values()]
    .sort((a, b) => b.totalMs - a.totalMs)
    .map(({ frame, selfMs, totalMs, children }) => ({
      name: frame.name,
      url: frame.url,
      line: frame.line,
      selfMs,
      totalMs,
      children: toNodes(children),
    }));
}

/** O(samples × stack depth). */
export function aggregateCpu(samples: readonly Sampled[], fromMs = -Infinity, toMs = Infinity): CpuView {
  const functions = new Map<string, CpuFunction & { by: Map<string, number> }>();
  const roots = new Map<string, Tree>();
  const chart: CpuView["chart"] = [];
  const open: { key: string; segment: CpuView["chart"][number] }[] = [];
  let sampledMs = 0;
  let count = 0;

  for (const { stack, startMs, durationMs } of samples) {
    if (startMs < fromMs || startMs > toMs) continue;
    count++;
    if (stack.length) sampledMs += durationMs;
    let level = roots;
    const counted = new Set<string>();
    stack.forEach((frame, depth) => {
      let node = level.get(frame.key);
      if (!node) {
        node = { frame, selfMs: 0, totalMs: 0, children: new Map() };
        level.set(frame.key, node);
      }
      const leaf = depth === stack.length - 1;
      node.totalMs += durationMs;
      if (leaf) node.selfMs += durationMs;
      level = node.children;

      let fn = functions.get(frame.key);
      if (!fn) {
        fn = { ...frame, selfMs: 0, totalMs: 0, callers: [], by: new Map() };
        functions.set(frame.key, fn);
      }
      // Recursion: a function counts once per sample in its total.
      if (!counted.has(frame.key)) fn.totalMs += durationMs;
      counted.add(frame.key);
      if (leaf) {
        fn.selfMs += durationMs;
        const caller = stack[depth - 1]?.name ?? "(top)";
        fn.by.set(caller, (fn.by.get(caller) ?? 0) + durationMs);
      }
    });

    let same = 0;
    while (same < stack.length && open[same]?.key === stack[same]?.key) same++;
    open.length = same;
    for (let depth = 0; depth < stack.length; depth++) {
      const frame = stack[depth] as Frame;
      const current = open[depth];
      if (current) current.segment.durationMs = startMs + durationMs - current.segment.startMs;
      else {
        const segment = { startMs, durationMs, depth, name: frame.name };
        open[depth] = { key: frame.key, segment };
        chart.push(segment);
      }
    }
  }

  // Bound the payload by discarding the narrowest chart segments first.
  const cutoff =
    chart.length > MAX_CHART
      ? ([...chart].sort((a, b) => b.durationMs - a.durationMs)[MAX_CHART]?.durationMs ?? 0)
      : -1;
  return {
    sampleCount: count,
    sampledMs,
    functions: [...functions.values()]
      .sort((a, b) => b.selfMs - a.selfMs)
      .slice(0, 500)
      .map(({ by, key, name, url, line, column, selfMs, totalMs }) => ({
        key,
        name,
        url,
        line,
        column,
        selfMs,
        totalMs,
        callers: [...by]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([caller, ms]) => ({ name: caller, selfMs: ms })),
      })),
    tree: toNodes(roots),
    chart: chart.filter((segment) => segment.durationMs > cutoff),
  };
}
