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
import { Application } from "./panels/Application.tsx";
import { Audit } from "./panels/Audit.tsx";
import { Browser } from "./panels/Browser.tsx";
import { Budgets } from "./panels/Budgets.tsx";
import { Compare } from "./panels/Compare.tsx";
import { Console } from "./panels/Console.tsx";
import { Coverage } from "./panels/Coverage.tsx";
import { Cpu } from "./panels/Cpu.tsx";
import { Elements } from "./panels/Elements.tsx";
import { Experiments } from "./panels/Experiments.tsx";
import { Findings } from "./panels/Findings.tsx";
import { Inspector } from "./panels/Inspector.tsx";
import { Journeys } from "./panels/Journeys.tsx";
import { Live } from "./panels/Live.tsx";
import { Log } from "./panels/Log.tsx";
import { Memory } from "./panels/Memory.tsx";
import { Network } from "./panels/Network.tsx";
import { Overview } from "./panels/Overview.tsx";
import { Projects } from "./panels/Projects.tsx";
import { Record } from "./panels/Record.tsx";
import { Rendering } from "./panels/Rendering.tsx";
import { Reports } from "./panels/Reports.tsx";
import { Resources } from "./panels/Resources.tsx";
import { Sessions } from "./panels/Sessions.tsx";
import { Settings } from "./panels/Settings.tsx";
import { Sources } from "./panels/Sources.tsx";
import { Timeline } from "./panels/Timeline.tsx";
import { useStore } from "./store.ts";

export const PANELS = {
  overview: { title: "Overview", hint: "How the page is doing, and what to do next", component: Overview },
  projects: { title: "Projects", hint: "The sites you test and where they run", component: Projects },
  record: {
    title: "Recording setup",
    hint: "What the next recording measures, and under which conditions",
    component: Record,
  },
  sessions: { title: "Sessions", hint: "Everything recorded for this project", component: Sessions },
  live: { title: "Live", hint: "What the page does while it is being recorded", component: Live },
  network: { title: "Network", hint: "What was loaded, how long it took and what it weighs", component: Network },
  timeline: { title: "Timeline", hint: "What the browser did, moment by moment", component: Timeline },
  cpu: { title: "CPU", hint: "Which functions used the processor", component: Cpu },
  audit: { title: "Audit", hint: "Lighthouse and accessibility scores, with what to improve", component: Audit },
  findings: {
    title: "Findings",
    hint: "Problems found by rules, each with its evidence and a fix",
    component: Findings,
  },
  inspector: { title: "Inspector", hint: "What is related to the current selection", component: Inspector },
  browser: { title: "Browser", hint: "Use the page and look inside it, side by side", component: Browser },
  elements: { title: "Elements", hint: "The document and its styles, which you can change", component: Elements },
  console: { title: "Console", hint: "Messages of the page, and a prompt to run code in it", component: Console },
  sources: { title: "Sources", hint: "Scripts, breakpoints and paused code", component: Sources },
  application: { title: "Application", hint: "What the page stored in the browser", component: Application },
  rendering: { title: "Rendering", hint: "Frames, layout shifts and screenshots", component: Rendering },
  memory: { title: "Memory", hint: "What the page keeps in memory, and what grows", component: Memory },
  coverage: { title: "Coverage", hint: "How much of the loaded code was used", component: Coverage },
  resources: { title: "Resources", hint: "Images, fonts, third parties and bundles", component: Resources },
  journeys: { title: "Journeys", hint: "Repeatable steps that a recording can perform", component: Journeys },
  experiments: {
    title: "Experiments",
    hint: "Repeated runs, with one setting changed to test an idea",
    component: Experiments,
  },
  compare: { title: "Compare", hint: "What changed between two sets of sessions", component: Compare },
  budgets: { title: "Budgets", hint: "Limits that a page must stay within", component: Budgets },
  reports: { title: "Reports", hint: "Files to share, and archives to open", component: Reports },
  settings: { title: "Settings and storage", hint: "Own domains, disk space and backups", component: Settings },
  log: { title: "Log", hint: "What Lagball did", component: Log },
} as const;
export type PanelId = keyof typeof PANELS;

const DARK = { ...themeDark, gap: 8 };
const LIGHT = { ...themeGithubLight, gap: 8 };
const components = Object.fromEntries(Object.entries(PANELS).map(([id, p]) => [id, p.component]));
let dock: DockviewApi | undefined;

/** What the shell shows about the workspace. `current` is the view that the sidebar highlights. */
interface Shell {
  readonly current: PanelId;
  readonly open: readonly string[];
  readonly groups: number;
  readonly tabs: boolean;
  readonly sidebar: boolean;
  /** Groups of the sidebar that the user closed. */
  readonly closed: readonly string[];
  readonly browser: BrowserLayout;
  /** True once the saved layout is back. A view asked for before that would be lost. */
  readonly restored: boolean;
}
/** Where the tools of the browser workspace are, and which share of the space the page has. */
export interface BrowserLayout {
  readonly tools: "right" | "bottom" | "hidden";
  readonly share: number;
}
const DEFAULT_BROWSER: BrowserLayout = { tools: "right", share: 0.58 };
export const useShell = create<Shell>(() => ({
  current: "overview",
  open: [],
  groups: 1,
  tabs: false,
  sidebar: true,
  closed: [],
  browser: DEFAULT_BROWSER,
  restored: false,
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
  // The open page needs the width, and the inspector is about recorded sessions.
  if (id === "browser") toggleSide("inspector", false);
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
  if (id === "inspector") add(id, { direction: "right" }, { initialWidth: 330 });
  else add(id, { direction: "below" }, { initialHeight: 170 });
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
  add("overview");
}

export function resetLayout(): void {
  if (dock) defaultLayout(dock);
  useShell.setState({ tabs: false, sidebar: true, closed: [], browser: DEFAULT_BROWSER });
}

/** The saved value holds the dock and the shell choices. Layouts saved before that are the dock alone. */
interface Saved {
  readonly dock: unknown;
  readonly tabs: boolean;
  readonly sidebar: boolean;
  /** Missing in layouts saved before the browser workspace existed. */
  readonly closed?: readonly string[];
  readonly browser?: BrowserLayout;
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
        const { tabs, sidebar, closed = [], browser = DEFAULT_BROWSER } = layout;
        useShell.setState({ tabs, sidebar, closed, browser });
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
        const { tabs, sidebar, closed, browser } = useShell.getState();
        call("settings.update", { layout: { dock: api.toJSON(), tabs, sidebar, closed, browser } }).catch(report);
      }, 400);
    };
    const sync = () => {
      const active = api.activePanel;
      const known = active && !isSide(active.id) ? (active.id as PanelId) : useShell.getState().current;
      useShell.setState({
        current: api.getPanel(known) ? known : ((api.panels.find((p) => !isSide(p.id))?.id ?? "overview") as PanelId),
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
      const kept = ["tabs", "sidebar", "closed", "browser"] as const;
      if (kept.some((key) => next[key] !== last[key])) persist();
    });
    sync();
    useShell.setState({ restored: true });
  }
  return (
    <div className={`h-full ${tabs ? "show-tabs" : "hide-tabs"}`}>
      <DockviewReact
        components={components}
        defaultTabComponent={Tab}
        theme={theme === "dark" ? DARK : LIGHT}
        onReady={(event) => void ready(event)}
      />
    </div>
  );
}
