// Every action of the app, in one list: the toolbar, the keyboard shortcuts and the palette all run these.
import { useCallback } from "react";
import { inspectPage, runAudit, startRecording } from "../actions.ts";
import { call } from "../api.ts";
import { attempt, openTool, TOOLS, useDebug } from "../debug.ts";
import type { IconName } from "../icons.tsx";
import { isActive, useActiveSession, useCurrentSession, useStore } from "../store.ts";
import {
  closeActivePanel,
  closeSplit,
  openBeside,
  openPanel,
  PANELS,
  type PanelId,
  resetLayout,
  toggleSide,
  useShell,
} from "../workspace.tsx";
import { openFix } from "./AiFix.tsx";
import { startTour } from "./Tour.tsx";

export interface Command {
  readonly name: string;
  readonly icon: IconName;
  readonly key: string;
  readonly enabled: boolean;
  readonly run: () => void;
}

function toggleTheme(): void {
  const theme = useStore.getState().theme === "dark" ? "light" : "dark";
  useStore.setState({ theme });
  call("settings.update", { theme }).catch(useStore.getState().report);
}

const toggleSidebar = () => useShell.setState((s) => ({ sidebar: !s.sidebar }));
const toggleTabs = () => useShell.setState((s) => ({ tabs: !s.tabs }));
const views = Object.keys(PANELS) as PanelId[];

export function useCommands(): Command[] {
  const active = useActiveSession();
  const environmentId = useStore((s) => s.environmentId);
  const session = useCurrentSession();
  const finished = session !== null && !isActive(session);
  const debugging = useDebug((s) => s.state !== null);
  const split = useShell((s) => s.groups > 1);
  const stop = useCallback(
    (command: "sessions.stop" | "sessions.cancel") =>
      active && call(command, { id: active.id }).catch(useStore.getState().report),
    [active],
  );
  const command = (name: string, run: () => void, key = "", enabled = true, icon: IconName = "arrow") => ({
    name,
    run,
    key,
    enabled,
    icon,
  });
  return [
    command(
      "Start recording",
      () => void startRecording(),
      "Ctrl+E",
      !active && !debugging && environmentId !== null,
      "record",
    ),
    command("Stop recording", () => void stop("sessions.stop"), "Ctrl+E", active?.kind === "recording", "stop"),
    command("Cancel session", () => void stop("sessions.cancel"), "", active !== null, "close"),
    command("Run audit", () => void runAudit(), "", !active && !debugging && environmentId !== null, "audit"),
    command(
      "Open debug browser",
      () => void inspectPage(),
      "",
      !active && !debugging && environmentId !== null,
      "browser",
    ),
    command("Close debug browser", () => void attempt(call("debug.stop", {})), "", debugging, "close"),
    command("Fix with AI: copy prompts for this session", () => openFix("findings"), "", finished, "ai"),
    command("Take the tour", startTour, "", true, "play"),
    command("Toggle sidebar", toggleSidebar, "Ctrl+B", true, "sidebar"),
    command("Toggle evidence inspector", () => toggleSide("inspector"), "Ctrl+I", true, "inspector"),
    command("Toggle log", () => toggleSide("log"), "Ctrl+J", true, "log"),
    command("Toggle light or dark theme", toggleTheme, "", true, "theme"),
    command("Show or hide tabs to arrange panels by dragging", toggleTabs, "", true, "tabs"),
    command("Close the split view", closeSplit, "", split, "split"),
    command("Close the active panel", closeActivePanel, "", true, "close"),
    command("Reset workspace layout", resetLayout, "", true, "reload"),
    command(
      "Change data folder (restarts Lagball)",
      () => void window.lagball.changeDataFolder().catch(useStore.getState().report),
      "",
      !active && !debugging,
      "projects",
    ),
    ...views.map((id) => {
      const tool = TOOLS.find((t) => t === id && t !== "network");
      return command(`Show ${PANELS[id].title}`, () => (tool ? openTool(tool) : openPanel(id)), "", true, id);
    }),
    ...views.map((id) => command(`Open beside: ${PANELS[id].title}`, () => openBeside(id), "", true, "split")),
  ];
}
