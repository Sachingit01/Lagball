import { useEffect, useRef, useState } from "react";
import { call } from "./api.ts";
import { closeDebug, ingestDebug, useDebug } from "./debug.ts";
import { ingestFrame } from "./frame.ts";
import { Icon } from "./icons.tsx";
import { ingestLive } from "./live.ts";
import { AiFix } from "./shell/AiFix.tsx";
import { useCommands } from "./shell/commands.ts";
import { Palette } from "./shell/Palette.tsx";
import { Sidebar } from "./shell/Sidebar.tsx";
import { Toolbar, ViewBar } from "./shell/Toolbar.tsx";
import { Tour } from "./shell/Tour.tsx";
import { useActiveSession, useStore } from "./store.ts";
import { toggleSide, useShell, Workspace } from "./workspace.tsx";

const SHORTCUTS: Record<string, string> = {
  b: "Toggle sidebar",
  i: "Toggle evidence inspector",
  j: "Toggle log",
};

const PROBLEM_MS = 12_000;
/** A failure is shown where the user looks. The log keeps it. */
function Problem() {
  const problem = useStore((s) => s.problem);
  const dismiss = () => useStore.setState({ problem: null });
  useEffect(() => {
    if (!problem) return;
    const timer = window.setTimeout(() => useStore.setState({ problem: null }), PROBLEM_MS);
    return () => window.clearTimeout(timer);
  }, [problem]);
  return (
    <div role="alert" className="fixed right-4 bottom-9 z-50">
      {problem && (
        <div className="toast flex w-[400px] max-w-[90vw] items-start gap-3 rounded-xl border border-(--danger)/50 bg-(--surface) p-3.5 shadow-(--float)">
          <span className="mt-0.5 text-(--danger)">
            <Icon name="critical" />
          </span>
          <div className="min-w-0 flex-1">
            <strong>That did not work</strong>
            <p className="m-0 break-words text-(--muted)">{problem}</p>
          </div>
          <button type="button" className="quiet px-1.5!" aria-label="Dismiss" onClick={dismiss}>
            <Icon name="close" size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

export function App() {
  const theme = useStore((s) => s.theme);
  const message = useStore((s) => s.log[0]);
  const active = useActiveSession();
  const commands = useCommands();
  const palette = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState(false);
  const restored = useShell((s) => s.restored);

  useEffect(() => {
    const { report, loadProjects } = useStore.getState();
    call("settings.get", {}).then((s) => useStore.setState({ theme: s.theme }), report);
    // The browser outlives a reload of this window.
    call("debug.state", {}).then((state) => state && useDebug.setState({ state }), report);
    loadProjects().then(() => setReady(true), report);
    return window.lagball.onEvent((event) => {
      if (event.type === "live") return ingestLive(event);
      if (event.type === "frame") return ingestFrame(event);
      if (event.type === "debug") return ingestDebug(event);
      if (event.type === "engine.exited") {
        closeDebug();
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
        if (empty(last) !== empty(next)) toggleSide("inspector", !empty(next));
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
      <div className="signal mx-3 shrink-0 rounded-full" data-live={active !== null} />
      <div className="mt-1.5 flex min-h-0 flex-1">
        <Sidebar ready={restored} />
        <div className="flex min-w-0 flex-1 flex-col pr-2">
          <ViewBar commands={commands} />
          <main className="min-h-0 flex-1">{ready && <Workspace />}</main>
        </div>
      </div>
      <footer className="flex items-center gap-2 px-2 py-0.5 text-[12px]">
        <button type="button" className="quiet min-h-6! px-2!" title="Ctrl+J" onClick={() => toggleSide("log")}>
          <Icon name="log" size={14} />
          Log
        </button>
        <span className={`truncate ${message?.includes("Error:") ? "text-(--danger)" : "text-(--muted)"}`}>
          {message ?? "No messages yet"}
        </span>
      </footer>
      <Problem />
      <AiFix />
      <Tour />
      <Palette commands={commands} dialog={palette} />
    </div>
  );
}
