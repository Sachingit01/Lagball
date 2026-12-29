import { z } from "zod";
import { AuditSummary, AuditThrottling, CpuView, Finding, IssueReport, TraceView } from "./analysis.ts";
import { BrowserCapabilities, CaptureConfig, Manifest } from "./capture.ts";
import {
  Breakpoint,
  DebugConditions,
  DebugScript,
  DebugState,
  DebugStorage,
  DomNode,
  NodeDetails,
  PageInput,
  PauseMode,
  RemoteProperty,
  RemoteValue,
  RequestDetails,
  StorageChange,
  StyleDeclaration,
  StyleRange,
} from "./debug.ts";
import { Annotation, Environment, HttpUrl, Id, Name, Project, Session, Settings } from "./entities.ts";
import {
  AllocationSite,
  BundleView,
  CoverageView,
  HeapDiff,
  HeapObject,
  HeapView,
  LeakSuspect,
  RenderingView,
  ResourceReport,
  Screenshot,
} from "./inspect.ts";
import { Budget, BudgetFields, BudgetResult, Comparison, RunGroup, SessionMetric } from "./metrics.ts";
import { NetworkRequest } from "./network.ts";
import { JourneyResult, Scenario, ScenarioFields, SecretName, Step } from "./scenario.ts";
import { Telemetry } from "./telemetry.ts";

const define = <I extends z.ZodType, O extends z.ZodType>(input: I, output: O) => ({ input, output });
const none = z.strictObject({});
const byId = z.strictObject({ id: Id });
const ok = z.object({ ok: z.literal(true) });
const bySession = z.strictObject({ sessionId: Id });
const range = { fromMs: z.number().optional(), toMs: z.number().optional() };

const ProjectFields = z.strictObject({ name: Name, description: z.string().max(2000) });
const EnvironmentFields = z.strictObject({ name: Name, baseUrl: HttpUrl });

const target = { projectId: Id, environmentId: Id, path: z.string().max(2048) };
const sessionIds = z.array(Id).min(1).max(50);
const HeapName = z.string().regex(/^heap-[a-z0-9-]{1,60}\.heapsnapshot$/);

export const EXPORT_FORMATS = ["html", "pdf", "json", "csv", "har", "lagball"] as const;
/** Raw files that may hold private data. They are only exported when named explicitly. */
export const RAW_ARTIFACTS = ["trace.json", "profile.cpuprofile", "lighthouse.json", "screenshots.json"] as const;
const ExportFile = z.object({
  fileName: z.string(),
  mimeType: z.string(),
  base64: z.string(),
  bytes: z.number(),
  /** What the file holds and what was left out, for review before sharing. */
  contents: z.array(z.string()),
});

export const commands = {
  "engine.health": define(none, z.object({ status: z.literal("ok"), pid: z.number(), schemaVersion: z.number() })),
  "jobs.cancel": define(z.strictObject({ requestId: Id }), z.object({ cancelled: z.boolean() })),

  "projects.list": define(none, z.array(Project)),
  "projects.create": define(ProjectFields, Project),
  "projects.update": define(ProjectFields.extend({ id: Id }), Project),
  "projects.delete": define(byId, ok),

  "environments.list": define(z.strictObject({ projectId: Id }), z.array(Environment)),
  "environments.create": define(EnvironmentFields.extend({ projectId: Id }), Environment),
  "environments.update": define(EnvironmentFields.extend({ id: Id }), Environment),
  "environments.delete": define(byId, ok),

  "sessions.list": define(z.strictObject({ projectId: Id }), z.array(Session)),
  "sessions.delete": define(byId, ok),
  "sessions.get": define(byId, z.object({ session: Session, manifest: Manifest.nullable() })),
  "sessions.start": define(
    z.strictObject({
      projectId: Id,
      environmentId: Id,
      path: z.string().max(2048),
      label: z.string().max(200),
      config: CaptureConfig,
      scenarioId: Id.optional(),
    }),
    Session,
  ),
  "sessions.update": define(
    z.strictObject({
      id: Id,
      label: z.string().max(200).optional(),
      release: z.string().max(200).optional(),
      pinned: z.boolean().optional(),
    }),
    Session,
  ),
  "sessions.stop": define(byId, ok),
  "sessions.cancel": define(byId, ok),

  /** Repeated recordings, or alternating baseline and candidate runs when a candidate is given. */
  "runs.start": define(
    z.strictObject({
      ...target,
      name: Name,
      config: CaptureConfig,
      scenarioId: Id.optional(),
      count: z.number().int().min(1).max(20),
      candidate: CaptureConfig.optional(),
    }),
    RunGroup,
  ),
  "runs.list": define(z.strictObject({ projectId: Id }), z.array(RunGroup)),
  "runs.cancel": define(byId, ok),

  "metrics.list": define(z.strictObject({ projectId: Id }), z.array(SessionMetric)),
  "comparisons.create": define(z.strictObject({ baselineIds: sessionIds, candidateIds: sessionIds }), Comparison),
  "budgets.list": define(z.strictObject({ projectId: Id }), z.array(Budget)),
  "budgets.create": define(z.strictObject({ projectId: Id, budget: BudgetFields }), Budget),
  "budgets.update": define(z.strictObject({ id: Id, budget: BudgetFields }), Budget),
  "budgets.delete": define(byId, ok),
  "budgets.evaluate": define(z.strictObject({ sessionIds, baselineIds: z.array(Id).max(50) }), z.array(BudgetResult)),
  "exports.create": define(
    z.strictObject({
      sessionIds,
      baselineIds: z.array(Id).max(50),
      format: z.enum(EXPORT_FORMATS),
      raw: z.array(z.enum(RAW_ARTIFACTS)).max(RAW_ARTIFACTS.length),
    }),
    ExportFile,
  ),
  /** base64 of a .lagball file. */
  "archives.import": define(z.strictObject({ projectId: Id, base64: z.base64() }), z.array(Session)),

  "scenarios.list": define(z.strictObject({ projectId: Id }), z.array(Scenario)),
  "scenarios.create": define(z.strictObject({ projectId: Id, definition: ScenarioFields }), Scenario),
  "scenarios.update": define(z.strictObject({ id: Id, definition: ScenarioFields }), Scenario),
  "scenarios.delete": define(byId, ok),
  "scenarios.result": define(bySession, JourneyResult.nullable()),
  /** Opens a visible browser and turns intentional actions into draft steps. */
  "scenarios.capture": define(z.strictObject(target), ok),
  "scenarios.captureStop": define(none, z.object({ steps: z.array(Step), notes: z.array(z.string()) })),
  /** Kept in engine memory until exit. Values can be set but never read back. */
  "secrets.set": define(
    z.strictObject({
      name: SecretName,
      value: z.string().min(4, "Use at least 4 characters, or it cannot be masked reliably").max(2000),
    }),
    ok,
  ),
  "secrets.names": define(none, z.array(z.string())),

  "rendering.get": define(
    z.strictObject({ sessionId: Id, slowFactor: z.number().min(1.1).max(20) }),
    RenderingView.nullable(),
  ),
  "screenshots.list": define(bySession, z.array(Screenshot).nullable()),
  "heap.capture": define(z.strictObject({ sessionId: Id, forceGc: z.boolean() }), z.object({ name: HeapName })),
  "heap.list": define(bySession, z.array(z.object({ name: HeapName, bytes: z.number() }))),
  "heap.analyze": define(z.strictObject({ sessionId: Id, name: HeapName }), HeapView),
  "heap.objects": define(
    z.strictObject({ sessionId: Id, name: HeapName, constructorName: z.string().max(1000) }),
    z.array(HeapObject),
  ),
  /** Shortest chain of references from a GC root. */
  "heap.path": define(
    z.strictObject({ sessionId: Id, name: HeapName, objectId: z.number().int() }),
    z.array(z.object({ via: z.string(), object: HeapObject })),
  ),
  "heap.compare": define(z.strictObject({ sessionId: Id, before: HeapName, after: HeapName }), HeapDiff),
  /** Constructors that grew between every two snapshots of the session. Needs at least three. */
  "heap.suspects": define(bySession, z.array(LeakSuspect)),
  "heap.allocations": define(bySession, z.array(AllocationSite).nullable()),
  "coverage.get": define(bySession, CoverageView.nullable()),
  "coverage.source": define(z.strictObject({ sessionId: Id, id: z.string().max(100) }), z.object({ text: z.string() })),
  /** The map text comes from a file the user picked; Lagball never fetches one. */
  "coverage.importMap": define(
    z.strictObject({ sessionId: Id, id: z.string().max(100), map: z.string().max(100_000_000) }),
    CoverageView,
  ),
  "resources.get": define(bySession, ResourceReport),
  "bundles.analyze": define(
    z.strictObject({ sessionId: Id.nullable(), stats: z.string().max(100_000_000) }),
    BundleView,
  ),

  "storage.usage": define(
    none,
    z.object({
      databaseBytes: z.number(),
      artifactBytes: z.number(),
      freeBytes: z.number(),
      warnBytes: z.number(),
      projects: z.array(z.object({ projectId: Id, name: z.string(), sessions: z.number(), bytes: z.number() })),
    }),
  ),
  /** Deletes finished, unpinned sessions older than the given number of days. */
  "storage.prune": define(
    z.strictObject({ projectId: Id, olderThanDays: z.number().int().min(0).max(3650), dryRun: z.boolean() }),
    z.object({ sessions: z.number(), bytes: z.number() }),
  ),
  "storage.backup": define(none, z.object({ path: z.string(), bytes: z.number() })),

  "browser.capabilities": define(none, BrowserCapabilities),
  "profiles.clear": define(z.strictObject({ projectId: Id }), ok),

  "telemetry.get": define(bySession, Telemetry.nullable()),
  "network.list": define(bySession, z.array(NetworkRequest)),
  "network.export": define(bySession, z.object({ fileName: z.string(), json: z.string() })),
  "trace.query": define(
    z.strictObject({ sessionId: Id, resolutionMs: z.number().min(0), ...range }),
    TraceView.nullable(),
  ),
  "cpu.query": define(z.strictObject({ sessionId: Id, ...range }), CpuView.nullable()),
  "audits.run": define(
    z.strictObject({
      projectId: Id,
      environmentId: Id,
      path: z.string().max(2048),
      formFactor: z.enum(["mobile", "desktop"]),
      throttling: AuditThrottling.optional(),
    }),
    Session,
  ),
  "audits.get": define(bySession, AuditSummary.nullable()),
  "audits.raw": define(bySession, z.object({ fileName: z.string(), json: z.string() })),
  "findings.list": define(bySession, z.array(Finding)),
  /** The findings as prompts. Also reads the heap snapshots, so it can take longer than the list. */
  "issues.list": define(bySession, IssueReport),

  /** One live page to inspect. Its data goes to the interface only and is never written to disk. */
  "debug.start": define(
    z.strictObject({ ...target, conditions: DebugConditions, headless: z.boolean(), persistProfile: z.boolean() }),
    DebugState,
  ),
  "debug.stop": define(none, ok),
  "debug.state": define(none, DebugState.nullable()),
  "debug.navigate": define(z.strictObject({ to: z.enum(["reload", "reload-without-cache", "back", "forward"]) }), ok),
  "debug.open": define(z.strictObject({ url: HttpUrl }), ok),
  "debug.conditions": define(DebugConditions, ok),
  /** Starts or stops the pictures of the page, which arrive as "frame" events. */
  "debug.show": define(z.strictObject({ on: z.boolean() }), ok),
  "debug.input": define(PageInput, ok),
  "debug.evaluate": define(
    z.strictObject({ expression: z.string().min(1).max(100_000), frameId: z.string().max(500).nullable() }),
    z.object({ value: RemoteValue, failed: z.boolean() }),
  ),
  "debug.properties": define(z.strictObject({ objectId: z.string().max(500) }), z.array(RemoteProperty)),

  /** Lets the page free the values that its console messages keep alive. */
  "debug.clearConsole": define(none, ok),

  "dom.children": define(
    z.strictObject({ id: z.number().int().nullable() }),
    z.object({ node: DomNode, children: z.array(DomNode), left: z.number() }),
  ),
  /** Text, a CSS selector or an XPath. Each result is a path of ids from the document down. */
  "dom.search": define(z.strictObject({ query: z.string().trim().min(1).max(1000) }), z.array(z.array(z.number()))),
  "dom.details": define(z.strictObject({ id: z.number().int() }), NodeDetails),
  "dom.setRule": define(z.strictObject({ range: StyleRange, declarations: z.array(StyleDeclaration).max(500) }), ok),
  "dom.html": define(z.strictObject({ id: z.number().int() }), z.object({ html: z.string() })),
  "dom.setHtml": define(z.strictObject({ id: z.number().int(), html: z.string().max(5_000_000) }), ok),
  "dom.highlight": define(z.strictObject({ id: z.number().int().nullable() }), ok),
  "dom.pick": define(z.strictObject({ on: z.boolean() }), ok),

  "sources.list": define(none, z.array(DebugScript)),
  /** Original file names from the script's source map, which the page's own browser loads. */
  "sources.originals": define(z.strictObject({ scriptId: z.string().max(100) }), z.array(z.string())),
  "sources.text": define(
    z.strictObject({ scriptId: z.string().max(100), file: z.string().max(600).nullable() }),
    z.object({ text: z.string(), startLine: z.number() }),
  ),
  "breakpoints.add": define(
    z.strictObject({
      scriptId: z.string().max(100),
      file: z.string().max(600).nullable(),
      line: z.number().int().min(0),
      condition: z.string().max(5000),
    }),
    Breakpoint,
  ),
  "breakpoints.remove": define(z.strictObject({ id: z.string().max(5000) }), ok),
  "debugger.control": define(z.strictObject({ action: z.enum(["pause", "resume", "over", "into", "out"]) }), ok),
  "debugger.pauseOn": define(z.strictObject({ mode: PauseMode }), ok),

  "application.get": define(none, DebugStorage),
  "application.records": define(
    z.strictObject({ database: z.string(), store: z.string(), skip: z.number().int().min(0) }),
    z.object({ records: z.array(z.object({ key: RemoteValue, value: RemoteValue })), more: z.boolean() }),
  ),
  "application.cached": define(
    z.strictObject({ cacheId: z.string(), skip: z.number().int().min(0) }),
    z.object({
      entries: z.array(z.object({ url: z.string(), method: z.string(), status: z.number() })),
      total: z.number(),
    }),
  ),
  "application.change": define(StorageChange, ok),

  "traffic.list": define(none, z.array(NetworkRequest)),
  "traffic.get": define(z.strictObject({ requestId: z.string().max(200) }), RequestDetails),
  "traffic.clear": define(none, ok),

  "annotations.list": define(bySession, z.array(Annotation)),
  "annotations.create": define(Annotation.omit({ id: true }).strict(), Annotation),
  "annotations.delete": define(byId, ok),

  "settings.get": define(none, Settings),
  "settings.update": define(Settings.partial().strict(), Settings),
} as const;

export type CommandName = keyof typeof commands;
export type CommandInput<K extends CommandName> = z.input<(typeof commands)[K]["input"]>;
export type CommandParsed<K extends CommandName> = z.output<(typeof commands)[K]["input"]>;
export type CommandOutput<K extends CommandName> = z.output<(typeof commands)[K]["output"]>;

export function isCommandName(value: unknown): value is CommandName {
  return typeof value === "string" && Object.hasOwn(commands, value);
}
