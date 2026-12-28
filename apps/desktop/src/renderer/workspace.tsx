// Dockable workspace with a persisted layout that falls back to the default when invalid.
import {
  type AddPanelOptions,
  type DockviewApi,
  DockviewDefaultTab,
  DockviewReact,
  type DockviewReadyEvent,
  type IDockviewPanelHeaderProps,
  themeDark,
  themeGithubLight,
} from "dockview-react";
import { create } from "zustand";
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

/** What the shell shows about the workspace. `current` is the view that the sidebar highlights. */
interface Shell {
  readonly current: PanelId;
  readonly open: readonly string[];
  readonly groups: number;
  readonly tabs: boolean;
  readonly sidebar: boolean;
}
export const useShell = create<Shell>(() => ({
  current: "projects",
  open: [],
  groups: 1,
  tabs: false,
  sidebar: true,
}));

/** Inspector and log sit beside the view that is being worked in; they never count as the current view. */
const isSide = (id: string) => id === "inspector" || id === "log";
const mainPanel = () => {
  const active = dock?.activePanel;
  return active && !isSide(active.id) ? active : dock?.getPanel(useShell.getState().current);
};
const add = (id: PanelId, position?: AddPanelOptions["position"], size?: Partial<AddPanelOptions>) =>
  dock?.addPanel({
    id,
    component: id,
    title: PANELS[id].title,
    ...(position ? { position } : {}),
    ...size,
  } as AddPanelOptions);

export function openPanel(id: PanelId): void {
  if (!dock) return;
  if (isSide(id)) {
    toggleSide(id as "inspector" | "log", true);
    return;
  }
  const panel = dock.getPanel(id);
  if (panel) {
    panel.api.setActive();
    return;
  }
  const beside = mainPanel();
  add(id, beside ? { referencePanel: beside.id, direction: "within" } : undefined);
}

export function toggleSide(id: "inspector" | "log", show = !dock?.getPanel(id)): void {
  if (!dock) return;
  const panel = dock.getPanel(id);
  if (!show) {
    if (panel) dock.removePanel(panel);
    return;
  }
  if (panel) {
    panel.api.setActive();
    return;
  }
  const active = mainPanel();
  if (id === "inspector") add(id, { direction: "right" }, { initialWidth: 320 });
  else add(id, { direction: "below" }, { initialHeight: 150 });
  active?.api.setActive(); // opening a side panel does not move the focus of the work
}

/** Shows a second view to the right of the current one, or moves the current one back. */
export function openBeside(id: PanelId): void {
  const current = mainPanel();
  if (!dock || !current || current.id === id || isSide(id)) return;
  const existing = dock.getPanel(id);
  if (existing) dock.removePanel(existing);
  add(id, { referencePanel: current.id, direction: "right" });
}

export function closeSplit(): void {
  const current = mainPanel();
  if (!dock || !current) return;
  for (const panel of [...dock.panels]) {
    if (!isSide(panel.id) && panel.group.id !== current.group.id) panel.api.moveTo({ group: current.group });
  }
  current.api.setActive();
}

/** A close button inside a tab cannot be reached by keyboard, so closing is a palette command instead. */
const Tab = (props: IDockviewPanelHeaderProps) => <DockviewDefaultTab hideClose {...props} />;

export function closeActivePanel(): void {
  if (dock?.activePanel) dock.removePanel(dock.activePanel);
}

function defaultLayout(api: DockviewApi): void {
  api.clear();
  add("projects");
}

export function resetLayout(): void {
  if (dock) defaultLayout(dock);
  useShell.setState({ tabs: false, sidebar: true });
}

/** The saved value holds the dock and the shell choices. Layouts saved before that are the dock alone. */
interface Saved {
  readonly dock: unknown;
  readonly tabs: boolean;
  readonly sidebar: boolean;
}
const isSaved = (value: unknown): value is Saved =>
  typeof value === "object" &&
  value !== null &&
  "dock" in value &&
  "tabs" in value &&
  typeof value.tabs === "boolean" &&
  "sidebar" in value &&
  typeof value.sidebar === "boolean";

export function Workspace() {
  const theme = useStore((s) => s.theme);
  const tabs = useShell((s) => s.tabs);
  async function ready({ api }: DockviewReadyEvent) {
    dock = api;
    const { report, note } = useStore.getState();
    const restore = (layout: unknown) => api.fromJSON(layout as Parameters<DockviewApi["fromJSON"]>[0]);
    try {
      const { layout } = await call("settings.get", {});
      if (isSaved(layout)) {
        useShell.setState({ tabs: layout.tabs, sidebar: layout.sidebar });
        restore(layout.dock);
      } else if (layout) restore(layout);
      else defaultLayout(api);
    } catch (error) {
      report(error);
      note("Saved layout could not be restored; using the default layout");
      defaultLayout(api);
    }
    let timer: number | undefined;
    const persist = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const { tabs, sidebar } = useShell.getState();
        call("settings.update", { layout: { dock: api.toJSON(), tabs, sidebar } }).catch(report);
      }, 400);
    };
    const sync = () => {
      const active = api.activePanel;
      const known = active && !isSide(active.id) ? (active.id as PanelId) : useShell.getState().current;
      useShell.setState({
        current: api.getPanel(known) ? known : ((api.panels.find((p) => !isSide(p.id))?.id ?? "projects") as PanelId),
        open: api.panels.map((p) => p.id),
        groups: api.groups.filter((g) => g.panels.some((p) => !isSide(p.id))).length,
      });
    };
    api.onDidLayoutChange(() => {
      sync();
      persist();
    });
    api.onDidActivePanelChange(sync);
    useShell.subscribe((next, last) => {
      if (next.tabs !== last.tabs || next.sidebar !== last.sidebar) persist();
    });
    sync();
  }
  return (
    <div className={`h-full ${tabs ? "show-tabs" : "hide-tabs"}`}>
      <DockviewReact
        components={components}
        defaultTabComponent={Tab}
        theme={theme === "dark" ? themeDark : themeGithubLight}
        onReady={(event) => void ready(event)}
      />
    </div>
  );
}
