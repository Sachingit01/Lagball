// The interface side of the debug browser: its last state, the console, and what each debug view has open.
import {
  type CodePlace,
  DEFAULT_DEBUG,
  type DebugConditions,
  type DebugEntry,
  type DebugState,
  type LagballEvent,
} from "@lagball/contracts";
import { useEffect, useRef } from "react";
import { create } from "zustand";
import { call } from "./api.ts";
import { forgetFrame } from "./frame.ts";
import { useStore } from "./store.ts";
import { useLoad } from "./ui.tsx";
import { openPanel, useShell } from "./workspace.tsx";

const MAX_ENTRIES = 2_000;

/** The tools beside the page in the browser workspace. */
export const TOOLS = ["elements", "console", "network", "sources", "application"] as const;
export type Tool = (typeof TOOLS)[number];

/** A script is remembered by its address, because its id changes with every reload. */
export interface OpenSource {
  readonly url: string;
  /** Line that is scrolled to, counted from 0 in the document. */
  readonly line: number | null;
  readonly file: string | null;
}

interface DebugStore {
  readonly state: DebugState | null;
  readonly entries: readonly DebugEntry[];
  readonly dropped: number;
  readonly history: readonly string[];
  readonly draft: { conditions: DebugConditions; headless: boolean; persistProfile: boolean };
  /** Elements that the user opened (true) or closed (false). */
  readonly toggled: ReadonlyMap<number, boolean>;
  readonly element: number | null;
  readonly source: OpenSource | null;
  readonly frameId: string | null;
  readonly tool: Tool;
}
/** Everything that refers to one browser and is worthless after it. */
const fresh = { entries: [], dropped: 0, toggled: new Map(), element: null, source: null, frameId: null } as const;

export const useDebug = create<DebugStore>(() => ({
  state: null,
  history: [],
  draft: { conditions: DEFAULT_DEBUG, headless: true, persistProfile: false },
  tool: "elements",
  ...fresh,
}));

/** Shows a tool beside the page, unless it already is a view of its own that is in front. */
export function openTool(tool: Tool): void {
  const { current, browser } = useShell.getState();
  useDebug.setState({ tool });
  if (current === tool) return;
  if (browser.tools === "hidden") useShell.setState({ browser: { ...browser, tools: "right" } });
  openPanel("browser");
}

export function closeDebug(): void {
  forgetFrame();
  useDebug.setState({ state: null, ...fresh });
}

export function ingestDebug({ state, entries, dropped }: Extract<LagballEvent, { type: "debug" }>): void {
  if (!state) {
    closeDebug();
    return;
  }
  const last = useDebug.getState();
  const pausedNow = state.paused && state.paused.frames[0]?.id !== last.state?.paused?.frames[0]?.id;
  useDebug.setState({
    state,
    ...(entries.length ? { entries: [...last.entries, ...entries].slice(-MAX_ENTRIES) } : {}),
    dropped: last.dropped + dropped,
    ...(state.paused ? {} : { frameId: null }),
  });
  if (pausedNow) openTool("sources");
  if (state.picked && state.picked.turn !== last.state?.picked?.turn) {
    revealElement(state.picked.path);
    openTool("elements");
  }
}

/** Runs a debug command and reports its failure. */
export const attempt = (work: Promise<unknown>) => work.catch(useStore.getState().report);

export function showSource(place: CodePlace, original: { file: string; line: number } | null = null): void {
  useDebug.setState({ source: { url: place.url, line: original?.line ?? place.line, file: original?.file ?? null } });
  openTool("sources");
}

/** Opens every ancestor of an element and selects it. The path starts at the document. */
export function revealElement(path: readonly number[]): void {
  const toggled = new Map(useDebug.getState().toggled);
  for (const id of path.slice(0, -1)) toggled.set(id, true);
  useDebug.setState({ toggled, element: path.at(-1) ?? null });
}

/** Loads again when `version` changes. The old data stays visible until then, so nothing flickers. */
export function useVersioned<T>(key: string, version: unknown, load: () => Promise<T>) {
  const result = useLoad(key, load);
  const { reload } = result;
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    reload();
  }, [version, reload]);
  return result;
}

export async function startDebug(): Promise<void> {
  const { projectId, environmentId, path } = useStore.getState();
  if (!projectId || !environmentId) return;
  const state = await call("debug.start", { projectId, environmentId, path, ...useDebug.getState().draft });
  // Events can be ahead of this answer.
  useDebug.setState((last) => ({ state: last.state ?? state }));
}
