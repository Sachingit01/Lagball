// Dockable workspace with a persisted layout that falls back to the default when invalid.
import {
  type DockviewApi,
  DockviewDefaultTab,
  DockviewReact,
  type DockviewReadyEvent,
  type IDockviewPanelHeaderProps,
  themeDark,
  themeGithubLight,
} from "dockview-react";
import { call } from "./api.ts";
import { Audit } from "./panels/Audit.tsx";
import { Budgets } from "./panels/Budgets.tsx";
import { Compare } from "./panels/Compare.tsx";
import { Coverage } from "./panels/Coverage.tsx";
import { Cpu } from "./panels/Cpu.tsx";
import { Experiments } from "./panels/Experiments.tsx";
import { Findings } from "./panels/Findings.tsx";
import { Inspector } from "./panels/Inspector.tsx";
import { Journeys } from "./panels/Journeys.tsx";
import { Live } from "./panels/Live.tsx";
import { Log } from "./panels/Log.tsx";
import { Memory } from "./panels/Memory.tsx";
import { Network } from "./panels/Network.tsx";
import { Projects } from "./panels/Projects.tsx";
import { Record } from "./panels/Record.tsx";
import { Rendering } from "./panels/Rendering.tsx";
import { Reports } from "./panels/Reports.tsx";
import { Resources } from "./panels/Resources.tsx";
import { Sessions } from "./panels/Sessions.tsx";
import { Settings } from "./panels/Settings.tsx";
import { Timeline } from "./panels/Timeline.tsx";
import { useStore } from "./store.ts";

export const PANELS = {
  projects: { title: "Projects", component: Projects },
  record: { title: "Recording setup", component: Record },
  sessions: { title: "Sessions", component: Sessions },
  live: { title: "Live", component: Live },
  network: { title: "Network", component: Network },
  timeline: { title: "Timeline", component: Timeline },
  cpu: { title: "CPU", component: Cpu },
  audit: { title: "Audit", component: Audit },
  findings: { title: "Findings", component: Findings },
  inspector: { title: "Inspector", component: Inspector },
  rendering: { title: "Rendering", component: Rendering },
  memory: { title: "Memory", component: Memory },
  coverage: { title: "Coverage", component: Coverage },
  resources: { title: "Resources", component: Resources },
  journeys: { title: "Journeys", component: Journeys },
  experiments: { title: "Experiments", component: Experiments },
  compare: { title: "Compare", component: Compare },
  budgets: { title: "Budgets", component: Budgets },
  reports: { title: "Reports", component: Reports },
  settings: { title: "Settings and storage", component: Settings },
  log: { title: "Log", component: Log },
} as const;
export type PanelId = keyof typeof PANELS;

const components = Object.fromEntries(Object.entries(PANELS).map(([id, p]) => [id, p.component]));
let dock: DockviewApi | undefined;

export function openPanel(id: PanelId): void {
  if (!dock) return;
  const panel = dock.getPanel(id);
  if (panel) panel.api.setActive();
  else {
    const main = dock.getPanel("projects") ?? dock.panels.find((p) => p.id !== "inspector" && p.id !== "log");
    dock.addPanel({
      id,
      component: id,
      title: PANELS[id].title,
      ...(main ? { position: { referencePanel: main, direction: "within" } } : {}),
    });
  }
}

/** A close button inside a tab cannot be reached by keyboard, so closing is a palette command instead. */
const Tab = (props: IDockviewPanelHeaderProps) => <DockviewDefaultTab hideClose {...props} />;

export function closeActivePanel(): void {
  if (dock?.activePanel) dock.removePanel(dock.activePanel);
}

function defaultLayout(api: DockviewApi): void {
  api.clear();
  const main: PanelId[] = ["projects", "record", "sessions", "live", "network", "timeline", "cpu", "audit", "findings"];
  for (const id of main) {
    api.addPanel({
      id,
      component: id,
      title: PANELS[id].title,
      ...(id === "projects" ? {} : { position: { referencePanel: "projects", direction: "within" } }),
    });
  }
  api.addPanel({
    id: "inspector",
    component: "inspector",
    title: "Inspector",
    initialWidth: 300,
    position: { direction: "right" },
  });
  api.addPanel({
    id: "log",
    component: "log",
    title: "Log",
    initialHeight: 120,
    position: { referencePanel: "projects", direction: "below" },
  });
  api.getPanel("projects")?.api.setActive();
}

export function resetLayout(): void {
  if (dock) defaultLayout(dock);
}

export function Workspace() {
  const theme = useStore((s) => s.theme);
  async function ready({ api }: DockviewReadyEvent) {
    dock = api;
    const { report, note } = useStore.getState();
    try {
      const { layout } = await call("settings.get", {});
      if (layout) api.fromJSON(layout as Parameters<DockviewApi["fromJSON"]>[0]);
      else defaultLayout(api);
    } catch (error) {
      report(error);
      note("Saved layout could not be restored; using the default layout");
      defaultLayout(api);
    }
    let timer: number | undefined;
    api.onDidLayoutChange(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => call("settings.update", { layout: api.toJSON() }).catch(report), 400);
    });
  }
  return (
    <DockviewReact
      components={components}
      defaultTabComponent={Tab}
      theme={theme === "dark" ? themeDark : themeGithubLight}
      onReady={(event) => void ready(event)}
    />
  );
}
