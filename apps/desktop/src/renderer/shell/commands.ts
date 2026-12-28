// Every action of the app, in one list: the toolbar, the keyboard shortcuts and the palette all run these.
import { useCallback } from "react";
import { call } from "../api.ts";
import { useActiveSession, useStore } from "../store.ts";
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

export interface Command {
  readonly name: string;
  readonly key: string;
  readonly enabled: boolean;
  readonly run: () => void;
}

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
  const split = useShell((s) => s.groups > 1);
  const stop = useCallback(
    (command: "sessions.stop" | "sessions.cancel") =>
      active && call(command, { id: active.id }).catch(useStore.getState().report),
    [active],
  );
  const command = (name: string, run: () => void, key = "", enabled = true) => ({ name, run, key, enabled });
  return [
    command("Start recording", () => void startRecording(), "Ctrl+E", !active && environmentId !== null),
    command("Stop recording", () => void stop("sessions.stop"), "Ctrl+E", active?.kind === "recording"),
    command("Cancel session", () => void stop("sessions.cancel"), "", active !== null),
    command("Toggle sidebar", toggleSidebar, "Ctrl+B"),
    command("Toggle evidence inspector", () => toggleSide("inspector"), "Ctrl+I"),
    command("Toggle log", () => toggleSide("log"), "Ctrl+J"),
    command("Toggle light or dark theme", toggleTheme),
    command("Show or hide tabs to arrange panels by dragging", toggleTabs),
    command("Close the split view", closeSplit, "", split),
    command("Close the active panel", closeActivePanel),
    command("Reset workspace layout", resetLayout),
    command(
      "Change data folder (restarts PULSE)",
      () => void window.pulse.changeDataFolder().catch(useStore.getState().report),
      "",
      !active,
    ),
    ...views.map((id) => command(`Show ${PANELS[id].title}`, () => openPanel(id))),
    ...views.map((id) => command(`Open beside: ${PANELS[id].title}`, () => openBeside(id))),
  ];
}
