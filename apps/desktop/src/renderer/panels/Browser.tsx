// The browser workspace: the open page on one side, the tools that look into it on the other.
import type { DebugState } from "@lagball/contracts";
import { type ComponentType, useState } from "react";
import { startRecording } from "../actions.ts";
import { call } from "../api.ts";
import { attempt, TOOLS, type Tool, useDebug } from "../debug.ts";
import { Icon } from "../icons.tsx";
import { MODES } from "../modes.ts";
import { Split } from "../split.tsx";
import { useStore } from "../store.ts";
import { Embedded, Panel } from "../ui.tsx";
import { type BrowserLayout, PANELS, useShell } from "../workspace.tsx";
import { Application } from "./Application.tsx";
import { Console } from "./Console.tsx";
import { BrowserBar, Launch } from "./DebugPanel.tsx";
import { Elements } from "./Elements.tsx";
import { Network } from "./Network.tsx";
import { PageView } from "./PageView.tsx";
import { Sources } from "./Sources.tsx";

const VIEWS: Record<Tool, ComponentType> = {
  elements: Elements,
  console: Console,
  network: Network,
  sources: Sources,
  application: Application,
};

const setLayout = (change: Partial<BrowserLayout>) =>
  useShell.setState(({ browser }) => ({ browser: { ...browser, ...change } }));

/** Leaves the debug browser and measures the same page, when it belongs to the environment. */
async function recordThis(state: DebugState): Promise<void> {
  const { environments, environmentId, report, note } = useStore.getState();
  const base = environments.find((e) => e.id === environmentId)?.baseUrl;
  const url = new URL(state.url);
  if (!base || url.origin !== new URL(base).origin) {
    note("The open page is on another site, so the path that was set before is recorded");
  } else {
    useStore.setState({ path: `${url.pathname}${url.search}` });
  }
  try {
    await call("debug.stop", {});
    await startRecording();
  } catch (error) {
    report(error);
  }
}

function Tools({ state }: { state: DebugState }) {
  const tool = useDebug((s) => s.tool);
  const errors = useDebug((s) => s.entries.filter((e) => e.level === "error").length);
  const View = VIEWS[tool];
  const counts: Partial<Record<Tool, number>> = { console: errors, network: state.failedRequests };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1 border-b border-(--line) bg-(--surface) px-2 py-1.5">
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields */}
        <div role="group" aria-label="Tools" className="segmented">
          {TOOLS.map((id) => (
            <button
              key={id}
              type="button"
              className="px-2!"
              aria-pressed={id === tool}
              title={PANELS[id].hint}
              onClick={() => useDebug.setState({ tool: id })}
            >
              {PANELS[id].title}
              {counts[id] ? (
                <span className="rounded-full bg-(--danger)/18 px-1.5 text-[11px] text-(--danger)">
                  {counts[id]}
                  <span className="sr-only"> errors</span>
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <Embedded value={true}>
          <View />
        </Embedded>
      </div>
    </div>
  );
}

/** What can be done with the open page as a whole. */
function Actions({ state }: { state: DebugState }) {
  const tools = useShell((s) => s.browser.tools);
  const mode = useStore((s) => s.capture.mode);
  const layout = (value: BrowserLayout["tools"], icon: "split" | "bottom" | "desktop", label: string) => (
    <button
      type="button"
      className="px-2!"
      aria-label={label}
      title={label}
      aria-pressed={tools === value}
      onClick={() => setLayout({ tools: value })}
    >
      <Icon name={icon} />
    </button>
  );
  return (
    <>
      <button
        type="button"
        aria-pressed={state.picking}
        onClick={() => void attempt(call("dom.pick", { on: !state.picking }))}
      >
        <Icon name="pick" />
        {state.picking ? "Click an element in the page" : "Choose in the page"}
      </button>
      <button
        type="button"
        title={`Closes this browser and records the page: ${MODES[mode].title}`}
        onClick={() => void recordThis(state)}
      >
        <span className="text-(--danger)">
          <Icon name="record" />
        </span>
        Record this page
      </button>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields */}
      <div role="group" aria-label="Place of the tools" className="segmented">
        {layout("right", "split", "Tools on the right")}
        {layout("bottom", "bottom", "Tools below")}
        {layout("hidden", "desktop", "Only the page")}
      </div>
    </>
  );
}

function Workspace({ state }: { state: DebugState }) {
  const { tools, share } = useShell((s) => s.browser);
  const [scale, setScale] = useState(1);
  const page = <PageView state={state} onScale={setScale} />;
  return (
    <div className="flex h-full flex-col">
      <BrowserBar state={state} scale={scale} />
      <div className="min-h-0 flex-1">
        {tools === "hidden" ? (
          page
        ) : (
          <Split
            key={tools}
            label="Size of the page"
            share={share}
            onShare={(next) => setLayout({ share: next })}
            stacked={tools === "bottom"}
            first={page}
            second={<Tools state={state} />}
          />
        )}
      </div>
    </div>
  );
}

export function Browser() {
  const state = useDebug((s) => s.state);
  return (
    <Panel view="browser" actions={state && <Actions state={state} />}>
      {state ? <Workspace state={state} /> : <Launch />}
    </Panel>
  );
}
