// Everything derived from finished sessions: metrics, conditions, comparisons, budgets and report data.
import {
  auditConditions,
  buildIssues,
  CONDITION_OF,
  compareRuns,
  conditionsOf,
  type Evidence,
  evaluateBudgets,
  findFindings,
  type MemoryEvidence,
  metricsOf,
  type Run,
  sessionContext,
} from "@lagball/analysis";
import {
  type BudgetResult,
  type CaptureConfig,
  type Comparison,
  type Finding,
  type IssueReport,
  LagballError,
  type Session,
  type SessionMetric,
} from "@lagball/contracts";
import { auditDetails } from "@lagball/lighthouse-runner";
import { REPORT_LIMITATIONS, RETEST, type Report, type ReportSession } from "@lagball/reports";
import type {
  annotationRepository,
  budgetRepository,
  metricRepository,
  networkRepository,
  projectRepository,
  runGroupRepository,
  sessionRepository,
  settingsRepository,
} from "@lagball/storage";
import type { Views } from "./views.ts";

export interface HistoryDeps {
  readonly views: Views;
  readonly projects: ReturnType<typeof projectRepository>;
  readonly sessions: ReturnType<typeof sessionRepository>;
  readonly network: ReturnType<typeof networkRepository>;
  readonly metrics: ReturnType<typeof metricRepository>;
  readonly groups: ReturnType<typeof runGroupRepository>;
  readonly budgets: ReturnType<typeof budgetRepository>;
  readonly annotations: ReturnType<typeof annotationRepository>;
  readonly settings: ReturnType<typeof settingsRepository>;
}

/** Slow frames in the stored metric use this factor; the rendering panel can show others. */
const SLOW_FRAME_FACTOR = 1.5;
/** Growth that repeats needs two steps. */
const MIN_SNAPSHOTS = 3;
const isFinished = (s: Session) => s.state === "completed" || s.state === "failed";

export function createHistory(deps: HistoryDeps) {
  const { views, sessions, network, metrics } = deps;

  async function summarize(id: string): Promise<void> {
    const session = sessions.get(id);
    const [manifest, audit, journey] = await Promise.all([views.manifest(id), views.audit(id), views.journey(id)]);
    if (!manifest && !audit) return;
    metrics.replace(
      id,
      metricsOf({
        telemetry: await views.telemetry(id),
        requests: session.kind === "recording" ? network.list(id) : null,
        audit,
        rendering: await views.rendering(id, SLOW_FRAME_FACTOR),
        coverage: await views.coverage(id),
        journey,
        firstParty: deps.settings.get().firstParty,
        pageUrl: manifest?.url ?? audit?.url ?? "",
      }),
    );
    const scenario = journey ? `${journey.scenario} (revision ${journey.revision}, ${journey.scenarioId})` : "none";
    const conditions = manifest
      ? conditionsOf(manifest, scenario)
      : audit && auditConditions(audit, audit.browser ?? "unknown", audit.host ?? "unknown");
    if (conditions) sessions.update(id, { conditions });
  }

  /** Sessions recorded before metrics were stored, or cut short by a crash, are summarized on first use. */
  async function finished(id: string): Promise<Session> {
    const session = sessions.get(id);
    if (!isFinished(session)) throw new LagballError("conflict", "Only finished sessions can be used here");
    if (session.conditions) return session;
    await summarize(id);
    return sessions.get(id);
  }

  async function runOf(id: string): Promise<Run> {
    const session = await finished(id);
    const manifest = await views.manifest(id);
    return {
      metrics: metrics.bySession(id),
      requests: network.list(id),
      functions: (await views.cpu(id))?.functions ?? [],
      conditions: session.conditions,
      partial: session.state !== "completed" || (manifest?.partial.length ?? 0) > 0,
    };
  }
  async function runsOf(ids: readonly string[]): Promise<Run[]> {
    const runs: Run[] = [];
    // One at a time: each may hold a parsed CPU profile.
    for (const id of new Set(ids)) runs.push(await runOf(id));
    return runs;
  }

  /** The changed condition, when both sides come from one experiment and are split the way it ran them. */
  function intendedChange(baselineIds: readonly string[], candidateIds: readonly string[]): string | null {
    const baseline = baselineIds.map(sessions.get);
    const candidate = candidateIds.map(sessions.get);
    const groupId = baseline[0]?.groupId;
    if (!groupId || [...baseline, ...candidate].some((s) => s.groupId !== groupId)) return null;
    if (baseline.some((s) => s.variant !== "baseline") || candidate.some((s) => s.variant !== "candidate")) return null;
    const { variable } = deps.groups.get(groupId);
    return variable && (CONDITION_OF[variable as keyof CaptureConfig] ?? null);
  }

  function assertSameProject(ids: readonly string[]): string {
    const owners = new Set(ids.map((id) => sessions.get(id).projectId));
    const [projectId] = owners;
    if (!projectId || owners.size > 1) throw new LagballError("invalid_input", "Pick sessions of one project");
    return projectId;
  }

  async function compare(baselineIds: readonly string[], candidateIds: readonly string[]): Promise<Comparison> {
    assertSameProject([...baselineIds, ...candidateIds]);
    if (baselineIds.some((id) => candidateIds.includes(id))) {
      throw new LagballError("invalid_input", "A session cannot be on both sides");
    }
    return compareRuns(
      await runsOf(baselineIds),
      await runsOf(candidateIds),
      intendedChange(baselineIds, candidateIds),
    );
  }

  async function evaluate(ids: readonly string[], baselineIds: readonly string[]): Promise<BudgetResult[]> {
    const budgets = deps.budgets.list(assertSameProject([...ids, ...baselineIds]));
    return budgets.length ? evaluateBudgets(budgets, await runsOf(ids), await runsOf(baselineIds)) : [];
  }

  async function evidenceOf(id: string): Promise<Evidence> {
    // Traces and profiles have no usable time without it, for example after a crash.
    const timed = (await views.manifest(id))?.startSeconds !== undefined;
    return {
      telemetry: await views.telemetry(id),
      requests: network.list(id),
      audit: await views.audit(id),
      page: await views.resources(id),
      coverage: await views.coverage(id),
      rendering: timed ? await views.rendering(id, SLOW_FRAME_FACTOR) : null,
      cpu: timed ? await views.cpu(id) : null,
    };
  }
  const findings = async (id: string): Promise<Finding[]> => findFindings(await evidenceOf(id));

  async function memoryOf(id: string): Promise<MemoryEvidence | null> {
    const files = views.heapFiles(id);
    const newest = files.at(-1);
    if (!newest) return null;
    return {
      snapshots: files.length,
      suspects: files.length < MIN_SNAPSHOTS ? [] : await views.heapSuspects(id),
      detached: (await views.heap(id, newest.name)).detached,
      allocations: await views.allocations(id),
    };
  }
  async function issues(id: string): Promise<IssueReport> {
    const evidence = { ...(await evidenceOf(id)), memory: await memoryOf(id) };
    const report = await views.auditReport(id);
    return {
      context: sessionContext(await views.manifest(id), evidence),
      issues: buildIssues(evidence, report === null ? undefined : auditDetails(report)),
    };
  }

  return {
    summarize,
    finished,
    compare,
    evaluate,
    findings,
    issues,
    async metricsOfProject(projectId: string): Promise<SessionMetric[]> {
      for (const s of sessions.list(projectId)) if (isFinished(s) && !s.conditions) await summarize(s.id);
      return metrics.byProject(projectId);
    },
    async report(ids: readonly string[], baselineIds: readonly string[]): Promise<Report> {
      const projectId = assertSameProject([...ids, ...baselineIds]);
      const describe =
        (role: ReportSession["role"]) =>
        async (id: string): Promise<ReportSession> => ({
          session: await finished(id),
          role,
          metrics: metrics.bySession(id).map(({ sessionId: _, ...metric }) => metric),
          partial: (await views.manifest(id))?.partial ?? [],
          annotations: deps.annotations.list(id),
        });
      const newest = ids.toSorted().at(-1) as string;
      return {
        format: "pulse-report",
        version: 1,
        generatedAt: new Date().toISOString(),
        project: deps.projects.get(projectId).name,
        sessions: [
          ...(await Promise.all(baselineIds.map(describe("baseline")))),
          ...(await Promise.all(ids.map(describe("candidate")))),
        ],
        comparison: baselineIds.length ? await compare(baselineIds, ids) : null,
        budgets: await evaluate(ids, baselineIds),
        findings: await findings(newest),
        largestRequests: network
          .list(newest)
          .sort((a, b) => (b.decodedBytes ?? 0) - (a.decodedBytes ?? 0))
          .slice(0, 25)
          .map(({ url, type, status, encodedBytes, decodedBytes }) => ({
            url,
            type,
            status,
            encodedBytes,
            decodedBytes,
          })),
        limitations: REPORT_LIMITATIONS,
        retest: RETEST,
      };
    },
  };
}

export type History = ReturnType<typeof createHistory>;
