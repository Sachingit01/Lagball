// What to look at and the three things to do with it. The second row belongs to the view below it.
import { DEVICES, NETWORKS } from "@lagball/contracts";
import { useDebug } from "../debug.ts";
import { Icon, type IconName } from "../icons.tsx";
import { useLive } from "../live.ts";
import { MODES, type Mode } from "../modes.ts";
import { sessionName } from "../sessions.ts";
import { useActiveSession, useStore } from "../store.ts";
import { ms } from "../ui.tsx";
import { closeSplit, openBeside, openPanel, PANELS, type PanelId, useShell } from "../workspace.tsx";
import type { Command } from "./commands.ts";
import { startTour } from "./Tour.tsx";

/** Views that show the selected session, so the session is chosen there. */
const SESSION_VIEWS = new Set<PanelId>([
  "overview",
  "live",
  "network",
  "timeline",
  "cpu",
  "audit",
  "findings",
  "rendering",
  "memory",
  "coverage",
  "resources",
  "journeys",
]);

function Toggle({ icon, label, on, run }: { icon: IconName; label: string; on?: boolean; run: () => void }) {
  return (
    <button
      type="button"
      className="quiet px-2!"
      aria-label={label}
      title={label}
      {...(on === undefined ? {} : { "aria-pressed": on })}
      onClick={run}
    >
      <Icon name={icon} />
    </button>
  );
}

function Elapsed() {
  const live = useLive(false);
  return <span className="mono">{(live.elapsedMs / 1000).toFixed(0)} s</span>;
}

/** The address that is opened, and what a recording of it collects. */
function Target() {
  const { path, capture, environments, environmentId } = useStore();
  const base = environments.find((e) => e.id === environmentId)?.baseUrl ?? "";
  return (
    <div
      data-tour="target"
      className="flex min-w-[200px] flex-1 items-center rounded-lg border border-(--line) bg-(--base) focus-within:border-(--edge)"
    >
      <span className="mono max-w-[38%] truncate pl-3 max-[1200px]:hidden text-(--muted)" title={base}>
        {base ? base.replace(/\/$/, "") : "No address yet"}
      </span>
      <input
        aria-label="Page to open"
        title="Page to open, relative to the environment"
        className="mono min-w-[30px] flex-1 border-0! bg-transparent! pr-1! pl-1! max-[1200px]:pl-3!"
        disabled={!base}
        value={path}
        onChange={(e) => useStore.setState({ path: e.target.value })}
      />
      <select
        aria-label="What to record"
        title="What a recording collects"
        className="shrink-0 border-0! bg-transparent!"
        value={capture.mode}
        onChange={(e) => useStore.setState({ capture: { ...capture, mode: e.target.value as Mode } })}
      >
        {Object.entries(MODES).map(([id, mode]) => (
          <option key={id} value={id}>
            {mode.title}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="quiet px-2!"
        aria-label="Recording conditions"
        title={`Recording conditions: ${DEVICES[capture.device].label}, ${NETWORKS[capture.network].label}`}
        onClick={() => openPanel("record")}
      >
        <Icon name="settings" />
      </button>
    </div>
  );
}

export function Toolbar({ commands, onSearch }: { commands: Command[]; onSearch: () => void }) {
  const state = useStore();
  const active = useActiveSession();
  const debugging = useDebug((s) => s.state !== null);
  const run = (name: string) => commands.find((c) => c.name === name)?.run();
  const blocked = !state.environmentId
    ? "Add an environment in Projects first"
    : debugging
      ? "Close the debug browser first"
      : active
        ? `Wait until the ${active.kind} has finished`
        : "";
  return (
    <header className="flex flex-wrap items-center gap-2 px-3 pt-2.5 pb-1.5">
      <h1 className="title m-0 mr-1 flex items-center gap-2 text-[14px]">
        <img alt="" className="size-7" src={new URL("../../../assets/lagball.svg", import.meta.url).href} />
        <span className="max-[1200px]:sr-only">Lagball</span>
      </h1>
      <select
        aria-label="Project"
        title="Project"
        className="max-w-[210px]"
        value={state.projectId ?? ""}
        onChange={(e) => void state.selectProject(e.target.value).catch(state.report)}
      >
        {state.projects.length === 0 && <option value="">No projects</option>}
        {state.projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Environment"
        title="Environment"
        className="max-w-[120px]"
        value={state.environmentId ?? ""}
        onChange={(e) => useStore.setState({ environmentId: e.target.value })}
      >
        {state.environments.length === 0 && <option value="">No environments</option>}
        {state.environments.map((env) => (
          <option key={env.id} value={env.id}>
            {env.name}
          </option>
        ))}
      </select>
      <Target />
      {active?.kind === "recording" ? (
        <>
          <button type="button" className="primary" title="Ctrl+E" onClick={() => run("Stop recording")}>
            <Icon name="stop" />
            Stop
          </button>
          <button type="button" onClick={() => run("Cancel session")}>
            Cancel
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            data-tour="record"
            className="primary"
            title={blocked || "Record the page while you use it (Ctrl+E)"}
            disabled={blocked !== ""}
            onClick={() => run("Start recording")}
          >
            <Icon name="record" />
            Record
          </button>
          <button
            type="button"
            data-tour="audit"
            title={blocked || "Score the page with Lighthouse and accessibility checks"}
            disabled={blocked !== ""}
            onClick={() => run("Run audit")}
          >
            <Icon name="audit" />
            Audit
          </button>
          <button
            type="button"
            data-tour="inspect"
            title={debugging ? "Go to the open page" : blocked || "Open the page and look inside it"}
            disabled={blocked !== "" && !debugging}
            onClick={() => (debugging ? openPanel("browser") : run("Open debug browser"))}
          >
            <Icon name="browser" />
            Inspect
          </button>
          {active && (
            <button type="button" onClick={() => run("Cancel session")}>
              Cancel {active.kind}
            </button>
          )}
        </>
      )}
      <span
        className={`flex min-w-[64px] items-center gap-1.5 ${active ? "font-semibold text-(--accent)" : "text-(--muted)"}`}
      >
        <span
          aria-hidden="true"
          className={`size-2 rounded-full ${active ? "recording bg-(--danger)" : debugging ? "bg-(--accent)" : "bg-(--good)"}`}
        />
        <span role="status">
          {active
            ? active.state === "recording"
              ? "Recording"
              : `${active.kind} ${active.state}`
            : debugging
              ? "Page open"
              : "Ready"}
        </span>
        {active?.state === "recording" && <Elapsed />}
      </span>
      <div className="ml-auto flex items-center gap-1">
        <button type="button" data-tour="search" title="Search views and actions" onClick={onSearch}>
          <Icon name="search" />
          <kbd className="mono text-[11px]! text-(--muted) max-[1200px]:hidden">Ctrl K</kbd>
          <span className="sr-only">Commands</span>
        </button>
        <Toggle icon="info" label="Take the tour" run={startTour} />
        <Toggle icon="theme" label="Light or dark theme" run={() => run("Toggle light or dark theme")} />
      </div>
    </header>
  );
}

/** What the view below shows, and how the views are arranged. */
export function ViewBar({ commands }: { commands: Command[] }) {
  const { sessions, sessionId, selectSession, selection, select } = useStore();
  const { current, groups, open, tabs, sidebar } = useShell();
  const run = (name: string) => commands.find((c) => c.name === name)?.run();
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-2 pb-1.5">
      <Toggle icon="sidebar" label="Sidebar (Ctrl+B)" on={sidebar} run={() => run("Toggle sidebar")} />
      {SESSION_VIEWS.has(current) && (
        <label className="flex min-w-0 items-center gap-2 text-(--muted)">
          Showing
          <select
            aria-label="Session"
            title="Session shown in this view"
            className="max-w-[380px] text-(--text)"
            value={sessionId ?? ""}
            onChange={(e) => selectSession(e.target.value)}
          >
            {sessions.length === 0 && <option value="">No sessions</option>}
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {sessionName(s)}
              </option>
            ))}
          </select>
        </label>
      )}
      {selection.range && (
        <button
          type="button"
          title="Clear the selected time range"
          className="rounded-full!"
          onClick={() => select({ range: null, requestId: null })}
        >
          {ms(selection.range[0])} to {ms(selection.range[1])} selected
          <Icon name="close" size={12} />
        </button>
      )}
      <div className="ml-auto flex items-center gap-1">
        {groups > 1 ? (
          <Toggle icon="close" label="Close the split view" run={closeSplit} />
        ) : (
          <select
            aria-label="Open beside"
            title="Show a second view beside this one"
            className="quiet w-[84px] border-transparent! bg-transparent!"
            value=""
            onChange={(e) => openBeside(e.target.value as PanelId)}
          >
            <option value="">Split</option>
            {Object.entries(PANELS)
              .filter(([id]) => id !== current && id !== "inspector" && id !== "log")
              .map(([id, panel]) => (
                <option key={id} value={id}>
                  {panel.title}
                </option>
              ))}
          </select>
        )}
        <Toggle
          icon="tabs"
          label="Show tabs to arrange panels by dragging"
          on={tabs}
          run={() => run("Show or hide tabs to arrange panels by dragging")}
        />
        <Toggle
          icon="inspector"
          label="Evidence inspector (Ctrl+I)"
          on={open.includes("inspector")}
          run={() => run("Toggle evidence inspector")}
        />
      </div>
    </div>
  );
}
