import { useEffect, useRef, useState } from "react";
import { call } from "./api.ts";
import { Icon } from "./icons.tsx";
import { ingestLive } from "./live.ts";
import { useCommands } from "./shell/commands.ts";
import { Palette } from "./shell/Palette.tsx";
import { Sidebar } from "./shell/Sidebar.tsx";
import { Toolbar } from "./shell/Toolbar.tsx";
import { useActiveSession, useStore } from "./store.ts";
import { toggleSide, Workspace } from "./workspace.tsx";

const SHORTCUTS: Record<string, string> = {
  b: "Toggle sidebar",
  i: "Toggle evidence inspector",
  j: "Toggle log",
};

export function App() {
  const theme = useStore((s) => s.theme);
  const message = useStore((s) => s.log[0]);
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
  // The inspector appears with the first thing that can be inspected.
  useEffect(
    () =>
      useStore.subscribe(({ selection: next }, { selection: last }) => {
        const empty = (s: typeof next) => !s.range && !s.requestId;
        if (empty(last) && !empty(next)) toggleSide("inspector", true);
      }),
    [],
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const commandsRef = useRef(commands);
  commandsRef.current = commands;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      const find = (match: (c: (typeof commands)[number]) => boolean) =>
        commandsRef.current.find((c) => c.enabled && match(c))?.run();
      if (key === "k") palette.current?.showModal();
      else if (key === "e") find((c) => c.key === "Ctrl+E");
      else if (SHORTCUTS[key]) find((c) => c.name === SHORTCUTS[key]);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-full flex-col">
      <Toolbar commands={commands} onSearch={() => palette.current?.showModal()} />
      <div className="signal shrink-0" data-live={active !== null} />
      <div className="flex min-h-0 flex-1">
        <Sidebar ready={ready} />
        <main className="min-w-0 flex-1">{ready && <Workspace />}</main>
      </div>
      <footer className="flex items-center gap-2 border-t border-(--line) bg-(--surface) px-2 text-[12px]">
        <button type="button" className="quiet min-h-6!" title="Ctrl+J" onClick={() => toggleSide("log")}>
          <Icon name="log" />
          Log
        </button>
        <span className={`truncate ${message?.includes("Error:") ? "text-(--danger)" : "text-(--muted)"}`}>
          {message ?? "No messages yet"}
        </span>
      </footer>
      <Palette commands={commands} dialog={palette} />
    </div>
  );
}
