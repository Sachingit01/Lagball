// The three things Lagball does with a page: record it, audit it, or open it to look inside.
import { call } from "./api.ts";
import { startDebug, useDebug } from "./debug.ts";
import { useStore } from "./store.ts";
import { openPanel } from "./workspace.tsx";

export async function startRecording(): Promise<void> {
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

export async function runAudit(): Promise<void> {
  const { projectId, environmentId, path, audit, report, upsertSession, selectSession } = useStore.getState();
  if (!projectId || !environmentId) return;
  try {
    const session = await call("audits.run", { projectId, environmentId, path, ...audit });
    upsertSession(session);
    selectSession(session.id);
    openPanel("audit");
  } catch (error) {
    report(error);
  }
}

export async function inspectPage(): Promise<void> {
  openPanel("browser");
  if (useDebug.getState().state) return;
  try {
    await startDebug();
  } catch (error) {
    useStore.getState().report(error);
  }
}
