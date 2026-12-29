// UI state and shared selection. High-volume live data stays outside React state (see live.ts).
import {
  type AuditThrottling,
  type CaptureConfig,
  DEFAULT_CAPTURE,
  type Environment,
  type Project,
  type Session,
} from "@lagball/contracts";
import { create } from "zustand";
import { call } from "./api.ts";

export interface Selection {
  /** Shared time range in ms from recording start. */
  readonly range: readonly [number, number] | null;
  /** Request id of the selected network request. */
  readonly requestId: string | null;
  readonly functionKey: string | null;
}
const nothing: Selection = { range: null, requestId: null, functionKey: null };

interface State {
  projects: readonly Project[];
  environments: readonly Environment[];
  sessions: readonly Session[];
  projectId: string | null;
  environmentId: string | null;
  sessionId: string | null;
  selection: Selection;
  path: string;
  /** Journey that the next recording runs, or null for a manual one. */
  scenarioId: string | null;
  /** Sessions chosen for comparison, budgets and reports. */
  baselineIds: readonly string[];
  candidateIds: readonly string[];
  capture: CaptureConfig;
  audit: { readonly formFactor: "mobile" | "desktop"; readonly throttling: AuditThrottling };
  theme: "dark" | "light";
  log: readonly string[];
  /** The last failure, until the user has seen it. */
  problem: string | null;
  report(error: unknown): void;
  note(message: string): void;
  loadProjects(): Promise<void>;
  selectProject(id: string | null): Promise<void>;
  selectSession(id: string | null): void;
  select(change: Partial<Selection>): void;
  refreshSessions(): Promise<void>;
  upsertSession(session: Session): void;
}

const keep = <T extends { id: string }>(list: readonly T[], id: string | null): string | null =>
  list.some((item) => item.id === id) ? id : (list[0]?.id ?? null);

export const useStore = create<State>((set, get) => ({
  projects: [],
  environments: [],
  sessions: [],
  projectId: null,
  environmentId: null,
  sessionId: null,
  selection: nothing,
  path: "/",
  scenarioId: null,
  baselineIds: [],
  candidateIds: [],
  capture: DEFAULT_CAPTURE,
  audit: { formFactor: "mobile", throttling: { method: "simulate", custom: null } },
  theme: "dark",
  log: [],
  problem: null,
  report(error) {
    const problem = error instanceof Error ? error.message : String(error);
    get().note(`Error: ${problem}`);
    set({ problem });
  },
  note(message) {
    set({ log: [`${new Date().toLocaleTimeString()}  ${message}`, ...get().log].slice(0, 200) });
  },
  async loadProjects() {
    const projects = await call("projects.list", {});
    set({ projects });
    await get().selectProject(keep(projects, get().projectId));
  },
  async selectProject(projectId) {
    const [environments, sessions] = projectId
      ? await Promise.all([call("environments.list", { projectId }), call("sessions.list", { projectId })])
      : [[], []];
    const changed = projectId !== get().projectId;
    set({
      projectId,
      environments,
      sessions,
      environmentId: keep(environments, get().environmentId),
      sessionId: keep(sessions, get().sessionId),
      ...(changed ? { selection: nothing, scenarioId: null, baselineIds: [], candidateIds: [] } : {}),
    });
  },
  selectSession(sessionId) {
    set({ sessionId, selection: nothing });
  },
  select(change) {
    set({ selection: { ...get().selection, ...change } });
  },
  async refreshSessions() {
    const { projectId, sessionId } = get();
    const sessions = projectId ? await call("sessions.list", { projectId }) : [];
    const known = (id: string) => sessions.some((s) => s.id === id);
    set({
      sessions,
      sessionId: keep(sessions, sessionId),
      baselineIds: get().baselineIds.filter(known),
      candidateIds: get().candidateIds.filter(known),
    });
  },
  upsertSession(session) {
    if (session.projectId !== get().projectId) return;
    const others = get().sessions.filter((s) => s.id !== session.id);
    set({ sessions: [session, ...others].sort((a, b) => b.id.localeCompare(a.id)) });
  },
}));

export const isActive = (session: Session) => !["completed", "failed", "cancelled"].includes(session.state);
export const useCurrentSession = () => useStore((s) => s.sessions.find((x) => x.id === s.sessionId) ?? null);
export const useActiveSession = () => useStore((s) => s.sessions.find(isActive) ?? null);
