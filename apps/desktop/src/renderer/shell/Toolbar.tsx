// What to measure, the one primary action, and the controls that belong to the current view.
import { DEVICES, NETWORKS } from "@pulse/contracts";
import { Icon, type IconName } from "../icons.tsx";
import { sessionName } from "../sessions.ts";
import { useActiveSession, useStore } from "../store.ts";
import { closeSplit, openBeside, openPanel, PANELS, type PanelId, useShell } from "../workspace.tsx";
import type { Command } from "./commands.ts";

/** Views that show the selected session, so the session is chosen there. */
const SESSION_VIEWS = new Set<PanelId>([
  "sessions",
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
      className="quiet px-1.5!"
      aria-label={label}
      title={label}
      aria-pressed={on ?? false}
      onClick={run}
    >
      <Icon name={icon} />
    </button>
  );
}

export function Toolbar({ commands, onSearch }: { commands: Command[]; onSearch: () => void }) {
  const state = useStore();
  const active = useActiveSession();
  const { current, groups, open, tabs } = useShell();
  const run = (name: string) => commands.find((c) => c.name === name)?.run();
  const { capture } = state;
  return (
    <header className="flex flex-wrap items-center gap-2 bg-(--surface) px-3 py-1.5">
      <h1 className="m-0 mr-1 flex items-center gap-1.5 text-[13px] font-bold tracking-wide">
        <span className="text-(--accent)">
          <Icon name="live" />
        </span>
        PULSE
      </h1>
      <select
        aria-label="Project"
        title="Project"
        className="max-w-[180px]"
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
      <span aria-hidden="true" className="text-(--muted)">
        /
      </span>
      <select
        aria-label="Environment"
        title="Environment"
        className="max-w-[160px]"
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
        <button
          type="button"
          className="primary"
          title={state.environmentId ? "Ctrl+E" : "Add an environment in Projects first"}
          disabled={!state.environmentId || active !== null}
          onClick={() => run("Start recording")}
        >
          <Icon name="record" />
          Record
        </button>
      )}
      <span role="status" className={active ? "font-semibold text-(--accent)" : "text-(--muted)"}>
        {active ? `${active.kind} ${active.state}` : "Ready"}
      </span>
      <button
        type="button"
        className="quiet max-w-full truncate text-(--muted)!"
        title="Recording setup"
        onClick={() => openPanel("record")}
      >
        {capture.mode} · {DEVICES[capture.device].label} · {NETWORKS[capture.network].label}
      </button>
      <div className="ml-auto flex flex-wrap items-center gap-1">
        {SESSION_VIEWS.has(current) && (
          <select
            aria-label="Session"
            title="Session shown in this view"
            className="max-w-[240px]"
            value={state.sessionId ?? ""}
            onChange={(e) => state.selectSession(e.target.value)}
          >
            {state.sessions.length === 0 && <option value="">No sessions</option>}
            {state.sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {sessionName(s)}
              </option>
            ))}
          </select>
        )}
        {groups > 1 ? (
          <Toggle icon="close" label="Close the split view" run={closeSplit} />
        ) : (
          <select
            aria-label="Open beside"
            title="Show a second view beside this one"
            className="w-[92px]"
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
        <Toggle icon="sidebar" label="Sidebar (Ctrl+B)" run={() => run("Toggle sidebar")} />
        <Toggle icon="theme" label="Light or dark theme" run={() => run("Toggle light or dark theme")} />
        <button type="button" title="Search views and actions" onClick={onSearch}>
          <Icon name="search" />
          <kbd className="text-[11px] text-(--muted)">Ctrl K</kbd>
          <span className="sr-only">Commands</span>
        </button>
      </div>
    </header>
  );
}
