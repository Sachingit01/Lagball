// One live page under inspection. Everything stays in memory and ends with the browser.
import { emulateDevice, type ManagedBrowser, throttle } from "@lagball/browser-manager";
import { monotonicSeconds } from "@lagball/collectors";
import {
  type CodePlace,
  type DebugConditions,
  type DebugEntry,
  type DebugState,
  LagballError,
  type PageFrame,
  type PageInput,
  type RemoteValue,
} from "@lagball/contracts";
import { createDom } from "./dom.ts";
import { wireOf } from "./protocol.ts";
import { createScreen } from "./screen.ts";
import { createSources } from "./sources.ts";
import { createStorage } from "./storage.ts";
import { createTraffic } from "./traffic.ts";
import { describe, formatLog, properties, type RemoteObject } from "./values.ts";

const PUBLISH_MS = 150;
/** A page that changes all the time must not make the interface read its lists all the time. */
const LIST_CHANGE_MS = 500;
const MAX_BATCH = 1_000;

export interface DebugUpdate {
  readonly state: DebugState;
  readonly entries: DebugEntry[];
  readonly dropped: number;
}

const LEVELS: Record<string, DebugEntry["level"]> = {
  error: "error",
  assert: "error",
  warning: "warning",
  debug: "debug",
  verbose: "debug",
};
const text = (value: string, type = "string"): RemoteValue => ({ type, text: value, objectId: null });

interface Exception {
  readonly text: string;
  readonly exception?: RemoteObject;
}
const thrown = ({ text: prefix, exception }: Exception): RemoteValue[] => [
  ...(prefix && prefix !== "Uncaught" ? [text(prefix)] : []),
  ...(exception ? [describe(exception)] : prefix === "Uncaught" ? [text(prefix)] : []),
];

export type DebugSession = Awaited<ReturnType<typeof createDebugSession>>;

export async function createDebugSession(
  { page, cdp }: Pick<ManagedBrowser, "page" | "cdp">,
  options: { conditions: DebugConditions; headless: boolean },
  publish: (update: DebugUpdate) => void,
  publishFrame: (frame: PageFrame) => void = () => {},
) {
  const wire = wireOf(cdp);
  const { send, on } = wire;
  let { conditions } = options;
  let picking = false;
  let picked: DebugState["picked"] = null;
  let entries: DebugEntry[] = [];
  let dropped = 0;
  let nextId = 0;
  let timer: NodeJS.Timeout | undefined;
  let closed = false;

  const changed = () => {
    if (!closed) timer ??= setTimeout(flush, PUBLISH_MS);
  };
  /** A number that rises after changes, at most once per interval. */
  function counter() {
    let value = 0;
    let waiting: NodeJS.Timeout | undefined;
    return {
      get value() {
        return value;
      },
      bump(): void {
        if (closed) return;
        waiting ??= setTimeout(() => {
          waiting = undefined;
          value++;
          changed();
        }, LIST_CHANGE_MS);
      },
      stop: () => clearTimeout(waiting),
    };
  }
  const domVersion = counter();
  const trafficVersion = counter();

  const sources = createSources(wire, changed);
  const dom = createDom(wire, { changed: domVersion.bump, placeOf: sources.placeOf });
  const storage = createStorage(wire);
  const screen = createScreen(wire, publishFrame);
  const traffic = createTraffic(cdp, wire, (await monotonicSeconds(cdp)).seconds, trafficVersion.bump);

  function state(): DebugState {
    const { requests, failed } = traffic.counts();
    return {
      url: page.url(),
      conditions,
      headless: options.headless,
      requests,
      failedRequests: failed,
      picking,
      picked,
      domVersion: domVersion.value,
      trafficVersion: trafficVersion.value,
      ...sources.state(),
    };
  }

  function flush(): void {
    clearTimeout(timer);
    timer = undefined;
    const update = { state: state(), entries, dropped };
    entries = [];
    dropped = 0;
    publish(update);
  }

  function add(kind: DebugEntry["kind"], level: DebugEntry["level"], values: RemoteValue[], place: CodePlace | null) {
    if (entries.length >= MAX_BATCH) dropped++;
    else entries.push({ id: String(nextId++), at: Date.now(), kind, level, values, place });
    changed();
  }
  const placeOf = (url: string | undefined, line: number | undefined, column = 0): CodePlace | null =>
    url ? { url, line: line ?? 0, column } : null;

  on("Runtime.consoleAPICalled", ({ type, args, stackTrace }) => {
    if (type === "endGroup") return;
    const frame = stackTrace?.callFrames[0];
    const values = type === "clear" ? [text("The page cleared its console")] : formatLog(args);
    add("log", LEVELS[type] ?? "info", values, placeOf(frame?.url, frame?.lineNumber, frame?.columnNumber));
  });
  on("Runtime.exceptionThrown", ({ exceptionDetails: e }) => {
    const frame = e.stackTrace?.callFrames[0];
    add("exception", "error", thrown(e), placeOf(e.url ?? frame?.url, e.lineNumber, e.columnNumber));
  });
  on("Log.entryAdded", ({ entry }) => {
    // The address of a failed request is what failed, not the code that asked for it.
    const failed = entry.source === "network" && entry.url;
    const values = [text(entry.text), ...(failed ? [text(failed)] : [])];
    add("browser", LEVELS[entry.level] ?? "info", values, failed ? null : placeOf(entry.url, entry.lineNumber));
  });
  on("Overlay.inspectNodeRequested", ({ backendNodeId }) => {
    picking = false;
    dom
      .pick(false)
      .then(() => dom.pathTo(backendNodeId))
      .then((path) => {
        picked = { turn: (picked?.turn ?? 0) + 1, path };
        changed();
      })
      .catch((error: Error) => add("browser", "error", [text(`Could not select the element: ${error.message}`)], null));
  });
  page.on("framenavigated", changed);

  for (const domain of ["Runtime", "Debugger", "Page", "DOM", "CSS", "Overlay", "Log"] as const) {
    await send(`${domain}.enable`);
  }
  for (const domain of ["DOMStorage", "IndexedDB", "ServiceWorker", "Accessibility"] as const) {
    await send(`${domain}.enable`);
  }

  async function apply(next: DebugConditions): Promise<void> {
    await emulateDevice(cdp, next.device, next.size);
    await throttle(cdp, { network: next.network, cpuSlowdown: next.cpuSlowdown, blockUrls: [] }, true);
    await send("Network.setCacheDisabled", { cacheDisabled: next.cacheDisabled });
    await send("Emulation.setScriptExecutionDisabled", { value: next.scriptDisabled });
    await send("Emulation.setEmulatedMedia", {
      media: next.print ? "print" : "",
      features: [
        { name: "prefers-color-scheme", value: next.colorScheme },
        { name: "prefers-reduced-motion", value: next.reducedMotion ? "reduce" : "" },
      ],
    });
    await send("Emulation.setEmulatedVisionDeficiency", { type: next.vision });
    await send("Overlay.setShowPaintRects", { result: next.paintRects });
    await send("Overlay.setShowLayoutShiftRegions", { result: next.layoutShifts });
    await send("Overlay.setShowDebugBorders", { show: next.layerBorders });
    await send("Overlay.setShowScrollBottleneckRects", { show: next.scrollBottlenecks });
    await send("Overlay.setShowFPSCounter", { show: next.fpsMeter });
    conditions = next;
    changed();
  }
  await apply(conditions);

  return {
    state,
    flush,
    apply,
    dom,
    sources,
    storage,
    traffic,
    properties: (objectId: string) => properties(wire, objectId),
    async pick(enabled: boolean): Promise<void> {
      await dom.pick(enabled);
      picking = enabled;
      changed();
    },
    async navigate(to: "reload" | "reload-without-cache" | "back" | "forward"): Promise<void> {
      if (sources.state().paused) await sources.control("resume");
      if (to === "reload" || to === "reload-without-cache") {
        await send("Page.reload", { ignoreCache: to === "reload-without-cache" });
        return;
      }
      const { currentIndex, entries: history } = await send("Page.getNavigationHistory");
      const target = history[currentIndex + (to === "back" ? -1 : 1)];
      if (target) await send("Page.navigateToHistoryEntry", { entryId: target.id });
    },
    async open(url: string): Promise<void> {
      if (sources.state().paused) await sources.control("resume");
      const { errorText } = await send("Page.navigate", { url });
      if (errorText) throw new LagballError("browser", `Could not open ${url}: ${errorText}`);
    },
    show: screen.show,
    async input(event: PageInput): Promise<void> {
      // A paused page takes no input, and Chrome would hold the answer back until it continues.
      if (!sources.state().paused) await screen.input(event);
    },
    /** Runs with the rights of the page, or of one paused function when a frame is given. */
    async evaluate(expression: string, frameId: string | null): Promise<{ value: RemoteValue; failed: boolean }> {
      add("input", "info", [text(expression, "code")], null);
      const shared = { expression, objectGroup: "console", includeCommandLineAPI: true, generatePreview: true };
      const { result, exceptionDetails } = frameId
        ? await send("Debugger.evaluateOnCallFrame", { ...shared, callFrameId: frameId })
        : await send("Runtime.evaluate", { ...shared, replMode: true, awaitPromise: true, userGesture: true });
      const value = describe(exceptionDetails?.exception ?? result);
      add("result", exceptionDetails ? "error" : "info", exceptionDetails ? thrown(exceptionDetails) : [value], null);
      return { value, failed: exceptionDetails !== undefined };
    },
    async clearConsole(): Promise<void> {
      entries = [];
      await send("Runtime.discardConsoleEntries");
      await send("Runtime.releaseObjectGroup", { objectGroup: "console" });
    },
    /** Stops publishing. The browser is closed by its owner. */
    end(): void {
      closed = true;
      clearTimeout(timer);
      screen.end();
      domVersion.stop();
      trafficVersion.stop();
    },
  };
}
