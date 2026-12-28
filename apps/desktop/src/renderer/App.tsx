import { useCallback, useEffect, useRef, useState } from "react";
import { call } from "./api.ts";
import { ingestLive } from "./live.ts";
import { sessionName } from "./sessions.ts";
import { useActiveSession, useStore } from "./store.ts";
import { closeActivePanel, openPanel, PANELS, type PanelId, resetLayout, Workspace } from "./workspace.tsx";

const NAV: readonly PanelId[] = [
  "projects",
  "record",
  "sessions",
  "live",
  "network",
  "timeline",
  "cpu",
  "audit",
  "findings",
  "inspector",
  "rendering",
  "memory",
  "coverage",
  "resources",
  "journeys",
  "experiments",
  "compare",
  "budgets",
  "reports",
  "settings",
  "log",
];

async function startRecording(): Promise<void> {
  const { projectId, environmentId, path, capture, scenarioId, report, upsertSession, selectSession } =
    useStore.getState();
  if (!projectId || !environmentId) return;
  try {
    const session = await call("sessions.start", {
      projectId,
      environmentId,
      path,
      label: "",
      config: capture,
      ...(scenarioId ? { scenarioId } : {}),
    });
    upsertSession(session);
    selectSession(session.id);
    openPanel("live");
  } catch (error) {
    report(error);
  }
}

function useCommands() {
  const active = useActiveSession();
  const environmentId = useStore((s) => s.environmentId);
  const theme = useStore((s) => s.theme);
  const stop = useCallback(
    (command: "sessions.stop" | "sessions.cancel") =>
      active && call(command, { id: active.id }).catch(useStore.getState().report),
    [active],
  );
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    useStore.setState({ theme: next });
    call("settings.update", { theme: next }).catch(useStore.getState().report);
  };
  return [
    {
      name: "Start recording",
      key: "Ctrl+E",
      enabled: !active && environmentId !== null,
      run: () => void startRecording(),
    },
    {
      name: "Stop recording",
      key: "Ctrl+E",
      enabled: active?.kind === "recording",
      run: () => void stop("sessions.stop"),
    },
    { name: "Cancel session", key: "", enabled: active !== null, run: () => void stop("sessions.cancel") },
    { name: "Close the active panel", key: "", enabled: true, run: closeActivePanel },
    { name: "Reset workspace layout", key: "", enabled: true, run: resetLayout },
    {
      name: "Change data folder (restarts PULSE)",
      key: "",
      enabled: !active,
      run: () => void window.pulse.changeDataFolder().catch(useStore.getState().report),
    },
    { name: "Toggle light or dark theme", key: "", enabled: true, run: toggleTheme },
    ...NAV.map((id) => ({ name: `Show ${PANELS[id].title}`, key: "", enabled: true, run: () => openPanel(id) })),
  ];
}

function Palette({
  commands,
  dialog,
}: {
  commands: ReturnType<typeof useCommands>;
  dialog: React.RefObject<HTMLDialogElement | null>;
}) {
  const [query, setQuery] = useState("");
  const matches = commands.filter((c) => c.enabled && c.name.toLowerCase().includes(query.toLowerCase()));
  const run = (command: (typeof matches)[number] | undefined) => {
    dialog.current?.close();
    command?.run();
  };
  return (
    <dialog ref={dialog} aria-label="Command palette" className="mt-24 w-[440px] p-2" onClose={() => setQuery("")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(matches[0]);
        }}
      >
        <input
          className="w-full"
          aria-label="Search commands"
          placeholder="Type a command"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </form>
      <ul className="m-0 max-h-72 list-none overflow-auto p-0">
        {matches.map((c) => (
          <li key={c.name}>
            <button type="button" className="mt-1 flex w-full justify-between" onClick={() => run(c)}>
              <span>{c.name}</span>
              <span className="text-(--muted)">{c.key}</span>
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}

export function App() {
  const state = useStore();
  const active = useActiveSession();
  const commands = useCommands();
  const palette = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const { report, loadProjects } = useStore.getState();
    call("settings.get", {}).then((s) => useStore.setState({ theme: s.theme }), report);
    loadProjects().then(() => setReady(true), report);
    return window.pulse.onEvent((event) => {
      if (event.type === "live") return ingestLive(event);
      if (event.type === "engine.exited") {
        useStore.getState().note("The engine process stopped; restarting. Running sessions are marked failed.");
        return void useStore.getState().loadProjects().catch(useStore.getState().report);
      }
      const { session } = event;
      useStore.getState().upsertSession(session);
      useStore.getState().note(`${session.kind} ${session.state}`);
    });
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);

  const commandsRef = useRef(commands);
  commandsRef.current = commands;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "k") palette.current?.showModal();
      else if (key === "e") commandsRef.current.find((c) => c.key === "Ctrl+E" && c.enabled)?.run();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const run = (name: string) => commands.find((c) => c.name === name)?.run();
  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-(--line) bg-(--surface) px-3 py-1.5">
        <h1 className="m-0 mr-2 text-sm font-bold tracking-widest text-(--accent)">PULSE</h1>
        <select
          aria-label="Project"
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
        <select
          aria-label="Session"
          className="max-w-[260px]"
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
        {active?.kind === "recording" ? (
          <>
            <button type="button" className="primary" onClick={() => run("Stop recording")}>
              ■ Stop
            </button>
            <button type="button" onClick={() => run("Cancel session")}>
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            className="primary"
            disabled={!state.environmentId || active !== null}
            onClick={() => run("Start recording")}
          >
            ● Record
          </button>
        )}
        <span role="status" className={active ? "text-(--danger)" : "text-(--muted)"}>
          {active ? `${active.kind} ${active.state}` : "idle"} · {state.capture.mode} · {state.capture.device} · network{" "}
          {state.capture.network}
        </span>
        <button type="button" className="ml-auto" onClick={() => palette.current?.showModal()}>
          Commands (Ctrl+K)
        </button>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Modules" className="flex w-36 flex-col gap-1 overflow-y-auto border-r border-(--line) p-2">
          {NAV.map((id) => (
            <button
              key={id}
              type="button"
              disabled={!ready}
              className="shrink-0 text-left"
              onClick={() => openPanel(id)}
            >
              {PANELS[id].title}
            </button>
          ))}
        </nav>
        <main className="min-w-0 flex-1">{ready && <Workspace />}</main>
      </div>
      <footer className="truncate border-t border-(--line) px-3 py-0.5 text-(--muted)">
        {state.log[0] ?? "Ready"}
      </footer>
      <Palette commands={commands} dialog={palette} />
    </div>
  );
}
