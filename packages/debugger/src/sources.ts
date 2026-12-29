// Scripts, source maps, breakpoints and stepping.
import { generatedPosition, originalPosition, readSourceMap, type SourceMapView } from "@lagball/analysis";
import {
  type Breakpoint,
  type CallFrame,
  type DebugScript,
  type DebugState,
  LagballError,
  type PauseMode,
} from "@lagball/contracts";
import type { Wire } from "./protocol.ts";
import { describe, type RemoteObject } from "./values.ts";

const MAX_MAP_BYTES = 50_000_000;
const MAX_FRAMES = 100;

interface Script extends DebugScript {
  readonly startColumn: number;
  readonly mapUrl: string;
}
/** The protocol calls a step, a request to pause and a debugger statement all "other". */
const REASONS: Record<string, string> = {
  other: "step or debugger statement",
  promiseRejection: "unhandled rejection",
};

const STEPS = {
  pause: "Debugger.pause",
  resume: "Debugger.resume",
  over: "Debugger.stepOver",
  into: "Debugger.stepInto",
  out: "Debugger.stepOut",
} as const;

export function createSources({ send, on }: Wire, changed: () => void) {
  const scripts = new Map<string, Script>();
  const maps = new Map<string, Promise<SourceMapView>>();
  const breakpoints = new Map<string, Breakpoint>();
  let paused: DebugState["paused"] = null;
  let pauseOn: PauseMode = "none";
  let version = 0;

  function script(id: string): Script {
    const found = scripts.get(id);
    if (!found) throw new LagballError("not_found", "This script is gone. The page was probably reloaded");
    return found;
  }

  async function readStream(handle: string): Promise<string> {
    const parts: Buffer[] = [];
    let size = 0;
    try {
      for (;;) {
        const { data, base64Encoded, eof } = await send("IO.read", { handle, size: 1_000_000 });
        const part = Buffer.from(data, base64Encoded ? "base64" : "utf8");
        parts.push(part);
        size += part.length;
        if (size > MAX_MAP_BYTES) throw new LagballError("unsupported", "The source map is larger than 50 MB");
        if (eof) return Buffer.concat(parts).toString("utf8");
      }
    } finally {
      await send("IO.close", { handle });
    }
  }

  /** The browser loads the map, with the cookies of the page, as its own developer tools do. */
  async function loadMap({ url, mapUrl }: Script): Promise<SourceMapView> {
    if (mapUrl.startsWith("data:")) return readSourceMap(await (await fetch(mapUrl)).text());
    if (!URL.canParse(mapUrl, url))
      throw new LagballError("invalid_input", "The address of the source map is not valid");
    const address = new URL(mapUrl, url);
    if (!/^https?:$/.test(address.protocol)) {
      throw new LagballError("unsupported", `Source maps cannot be loaded from ${address.protocol}`);
    }
    const { frameTree } = await send("Page.getFrameTree");
    const { resource } = await send("Network.loadNetworkResource", {
      frameId: frameTree.frame.id,
      url: address.href,
      options: { disableCache: false, includeCredentials: true },
    });
    if (!resource.success || !resource.stream) {
      const reason = resource.httpStatusCode ? `status ${resource.httpStatusCode}` : resource.netErrorName;
      throw new LagballError("browser", `The source map could not be loaded: ${reason ?? "unknown reason"}`);
    }
    return readSourceMap(await readStream(resource.stream));
  }

  function mapOf(found: Script): Promise<SourceMapView> {
    if (!found.hasMap) throw new LagballError("not_found", "This script has no source map");
    const known = maps.get(found.id);
    if (known) return known;
    const loading = loadMap(found);
    maps.set(found.id, loading);
    // A failed download can be tried again.
    loading.catch(() => maps.delete(found.id));
    return loading;
  }

  /** A script inside a document starts at a later line, while its map counts from the script itself. */
  const toDocument = (at: Script, line: number, column: number) => ({
    line: line + at.startLine,
    column: line === 0 ? column + at.startColumn : column,
  });
  const toScript = (at: Script, line: number, column: number) => ({
    line: line - at.startLine,
    column: line === at.startLine ? column - at.startColumn : column,
  });

  /** Source maps load after the pause is shown, because they can be slow or missing. */
  async function showOriginals(pause: NonNullable<DebugState["paused"]>): Promise<void> {
    const frames = await Promise.all(
      pause.frames.map(async (frame) => {
        const found = scripts.get(frame.scriptId);
        if (!found?.hasMap) return frame;
        try {
          const at = toScript(found, frame.place.line, frame.place.column);
          return { ...frame, original: originalPosition(await mapOf(found), at) };
        } catch {
          // The generated position stays visible, and opening the script shows why its map failed.
          return frame;
        }
      }),
    );
    if (paused !== pause || !frames.some((f) => f.original)) return;
    paused = { ...pause, frames };
    changed();
  }

  on("Debugger.scriptParsed", (e) => {
    // Scripts without an address come from the console or from eval.
    if (!e.url) return;
    scripts.set(e.scriptId, {
      id: e.scriptId,
      url: e.url,
      startLine: e.startLine,
      startColumn: e.startColumn,
      length: e.length ?? 0,
      hasMap: Boolean(e.sourceMapURL),
      mapUrl: e.sourceMapURL ?? "",
    });
    version++;
    changed();
  });
  on("Debugger.breakpointResolved", ({ breakpointId }) => {
    const found = breakpoints.get(breakpointId);
    if (found) breakpoints.set(breakpointId, { ...found, bound: true });
    changed();
  });
  on("Debugger.paused", ({ reason, data, callFrames, hitBreakpoints }) => {
    const frames = callFrames.slice(0, MAX_FRAMES).map(
      (frame): CallFrame => ({
        id: frame.callFrameId,
        name: frame.functionName || "(anonymous)",
        scriptId: frame.location.scriptId,
        place: {
          url: scripts.get(frame.location.scriptId)?.url ?? frame.url,
          line: frame.location.lineNumber,
          column: frame.location.columnNumber ?? 0,
        },
        original: null,
        scopes: frame.scopeChain.map((s) => ({ type: s.type, name: s.name ?? "", value: describe(s.object) })),
      }),
    );
    const detail =
      reason === "exception" || reason === "promiseRejection" ? describe(data as unknown as RemoteObject).text : "";
    const why = hitBreakpoints?.length ? "breakpoint" : (REASONS[reason] ?? reason);
    const pause = { reason: why, detail, frames };
    paused = pause;
    changed();
    void showOriginals(pause);
  });
  on("Debugger.resumed", () => {
    paused = null;
    changed();
  });
  on("Runtime.executionContextsCleared", () => {
    scripts.clear();
    maps.clear();
    paused = null;
    for (const [id, item] of breakpoints) breakpoints.set(id, { ...item, bound: false });
    version++;
    changed();
  });

  return {
    state: () => ({ paused, pauseOn, breakpoints: [...breakpoints.values()], scriptsVersion: version }),
    placeOf: (scriptId: string) => scripts.get(scriptId)?.url ?? "",
    list: (): DebugScript[] =>
      [...scripts.values()].map(({ id, url, startLine, length, hasMap }) => ({ id, url, startLine, length, hasMap })),
    async originals(scriptId: string): Promise<string[]> {
      return [...(await mapOf(script(scriptId))).files.keys()].sort();
    },
    async text(scriptId: string, file: string | null): Promise<{ text: string; startLine: number }> {
      const found = script(scriptId);
      if (file === null) {
        const { scriptSource } = await send("Debugger.getScriptSource", { scriptId });
        return { text: scriptSource, startLine: found.startLine };
      }
      const text = (await mapOf(found)).files.get(file);
      if (text === undefined) throw new LagballError("not_found", "The source map does not list this file");
      if (text === null)
        throw new LagballError("not_found", "The source map names this file but does not contain its text");
      return { text, startLine: 0 };
    },
    async addBreakpoint(scriptId: string, file: string | null, line: number, condition: string): Promise<Breakpoint> {
      const found = script(scriptId);
      const generated = file === null ? null : generatedPosition(await mapOf(found), file, line);
      const at = generated ? toDocument(found, generated.line, generated.column) : { line, column: 0 };
      const { breakpointId, locations } = await send("Debugger.setBreakpointByUrl", {
        url: found.url,
        lineNumber: at.line,
        columnNumber: at.column,
        condition,
      });
      const [actual] = locations;
      if (!actual) {
        await send("Debugger.removeBreakpoint", { breakpointId });
        throw new LagballError("invalid_input", "There is no code to stop at on this line");
      }
      const breakpoint: Breakpoint = {
        id: breakpointId,
        url: found.url,
        line: actual.lineNumber,
        original: file !== null && generated ? { file, line: generated.original } : null,
        condition,
        bound: true,
      };
      breakpoints.set(breakpointId, breakpoint);
      changed();
      return breakpoint;
    },
    async removeBreakpoint(id: string): Promise<void> {
      await send("Debugger.removeBreakpoint", { breakpointId: id });
      breakpoints.delete(id);
      changed();
    },
    async control(action: keyof typeof STEPS): Promise<void> {
      if (action !== "pause" && !paused) throw new LagballError("conflict", "The page is not paused");
      await send(STEPS[action]);
    },
    async pauseOnExceptions(mode: PauseMode): Promise<void> {
      await send("Debugger.setPauseOnExceptions", { state: mode });
      pauseOn = mode;
      changed();
    },
  };
}
