// Composition root: storage plus command handlers. No Electron dependency.

import { mkdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { analyzeBundle, resourceReport } from "@lagball/analysis";
import { detectBrowser } from "@lagball/browser-manager";
import { type CaptureConfig, LagballError, type LagballEvent, SCHEMA_VERSION } from "@lagball/contracts";
import {
  annotationRepository,
  artifactStore,
  budgetRepository,
  environmentRepository,
  lockFolder,
  metricRepository,
  networkRepository,
  openDatabase,
  projectRepository,
  runGroupRepository,
  scenarioRepository,
  sessionRepository,
  settingsRepository,
} from "@lagball/storage";
import pino, { type Logger } from "pino";
import { createAudits } from "./audits.ts";
import { createJourneyCapture } from "./capture.ts";
import { createDebugging } from "./debugging.ts";
import { createHistory } from "./history.ts";
import { createMaintenance } from "./maintenance.ts";
import { createRecorder, resolveTarget } from "./recorder.ts";
import { createRouter, type Handlers } from "./router.ts";
import { createRuns } from "./runs.ts";
import { createSharing } from "./sharing.ts";
import { createViews } from "./views.ts";

export interface EngineOptions {
  readonly dataDir: string;
  readonly emit: (event: LagballEvent) => void;
  readonly log?: Logger;
}

function openLocked(lock: ReturnType<typeof lockFolder>, path: string) {
  try {
    return openDatabase(path);
  } catch (error) {
    lock.release();
    throw error;
  }
}

export async function createEngine({ dataDir, emit, log = pino({ level: "info" }) }: EngineOptions) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const lock = lockFolder(join(dataDir, "engine.lock"));
  const db = openLocked(lock, join(dataDir, "pulse.sqlite"));
  const projects = projectRepository(db);
  const environments = environmentRepository(db);
  const sessions = sessionRepository(db);
  const settings = settingsRepository(db);
  const artifacts = artifactStore(db, join(dataDir, "artifacts"));

  const network = networkRepository(db);
  const annotations = annotationRepository(db);
  const profilesDir = join(dataDir, "profiles");
  const metrics = metricRepository(db);
  const groups = runGroupRepository(db);
  const budgets = budgetRepository(db);
  const scenarios = scenarioRepository(db);
  /** Never written anywhere. Gone when the engine exits. */
  const secrets = new Map<string, string>();

  const views = createViews({ artifacts });
  const repositories = { projects, sessions, network, metrics, groups, budgets, annotations, settings };
  const history = createHistory({ ...repositories, views });
  const sharing = createSharing({ ...repositories, views, history, artifacts });
  const { summarize } = history;
  const recorder = createRecorder({ sessions, artifacts, network, profilesDir, secrets, summarize, emit, log });
  const audits = createAudits({ sessions, artifacts, summarize, emit, log });
  const runs = createRuns({ recorder, groups, sessions, log });
  const capture = createJourneyCapture(profilesDir);
  const debug = createDebugging({ profilesDir, emit, log });

  async function deleteSession(id: string): Promise<void> {
    sessions.delete(id);
    views.forget(id);
    await artifacts.deleteSession(id);
  }
  const maintenance = createMaintenance({ db, dataDir, projects, sessions, artifacts, settings, deleteSession });

  /** Two browsers at work at the same time would disturb each other's measurements. */
  function assertIdle(): void {
    const busy =
      (runs.activeId && "a run group") ||
      (recorder.activeId && "a recording") ||
      (audits.isBusy() && "an audit") ||
      (capture.isBusy && "the journey recorder") ||
      (debug.isBusy && "the debug browser");
    if (busy) throw new LagballError("conflict", `Not possible while ${busy} is already running`);
  }

  /** Checks ownership, so ids from different projects cannot be combined. */
  function startInput(input: {
    projectId: string;
    environmentId: string;
    path: string;
    config: CaptureConfig;
    scenarioId?: string | undefined;
  }) {
    const { projectId, environmentId, path, config } = input;
    const { baseUrl, ...environment } = environments.get(environmentId);
    const scenario = input.scenarioId ? scenarios.get(input.scenarioId) : undefined;
    if (environment.projectId !== projectId || (scenario && scenario.projectId !== projectId)) {
      throw new LagballError("invalid_input", "The environment or journey belongs to another project");
    }
    return { projectId, environmentId, baseUrl, path, config, scenario };
  }

  /** The address to open, after checking that the environment belongs to the project. */
  function addressOf({ projectId, environmentId, path }: { projectId: string; environmentId: string; path: string }) {
    const environment = environments.get(environmentId);
    if (environment.projectId !== projectId) {
      throw new LagballError("invalid_input", "Environment belongs to another project");
    }
    return resolveTarget(environment.baseUrl, path);
  }

  const interrupted = sessions.failInterrupted();
  if (interrupted) log.warn({ interrupted }, "marked interrupted sessions as failed");
  await artifacts.reconcile();

  const ok = { ok: true } as const;
  const handlers = (jobs: Map<string, AbortController>): Handlers => ({
    "engine.health": () => ({ status: "ok", pid: process.pid, schemaVersion: SCHEMA_VERSION }),
    "jobs.cancel": ({ requestId }) => {
      const job = jobs.get(requestId);
      job?.abort();
      return { cancelled: job !== undefined };
    },
    "projects.list": () => projects.list(),
    "projects.create": (input) => projects.create(input),
    "projects.update": (input) => projects.update(input),
    "projects.delete": async ({ id }) => {
      const owned = sessions.list(id);
      if (
        owned.some((s) => s.id === recorder.activeId || s.groupId === (runs.activeId ?? "") || audits.isRunning(s.id))
      ) {
        throw new LagballError("conflict", "Stop the running session before deleting its project");
      }
      if (debug.projectId === id)
        throw new LagballError("conflict", "Close the debug browser before deleting its project");
      projects.delete(id);
      for (const session of owned) {
        views.forget(session.id);
        await artifacts.deleteSession(session.id);
      }
      await rm(join(profilesDir, id), { recursive: true, force: true });
      return ok;
    },
    "environments.list": ({ projectId }) => environments.list(projectId),
    "environments.create": (input) => environments.create(input),
    "environments.update": (input) => environments.update(input),
    "environments.delete": ({ id }) => {
      environments.delete(id);
      return ok;
    },
    "sessions.list": ({ projectId }) => sessions.list(projectId),
    "sessions.delete": async ({ id }) => {
      await deleteSession(id);
      return ok;
    },
    "sessions.get": async ({ id }) => ({ session: sessions.get(id), manifest: await views.manifest(id) }),
    "sessions.start": (input) => {
      assertIdle();
      return recorder.start({ ...startInput(input), label: input.label }).session;
    },
    "sessions.update": ({ id, label, release, pinned }) =>
      sessions.update(id, {
        ...(label === undefined ? {} : { label }),
        ...(release === undefined ? {} : { release }),
        ...(pinned === undefined ? {} : { pinned }),
      }),
    "sessions.stop": ({ id }) => {
      recorder.stop(id);
      return ok;
    },
    "sessions.cancel": ({ id }) => {
      if (audits.isRunning(id)) audits.cancel(id);
      else recorder.cancel(id);
      return ok;
    },
    "runs.start": ({ name, count, candidate, ...input }) => {
      assertIdle();
      return runs.start(name, { ...startInput(input), label: name }, count, candidate);
    },
    "runs.list": ({ projectId }) => groups.list(projectId),
    "runs.cancel": ({ id }) => {
      runs.cancel(id);
      return ok;
    },
    "metrics.list": ({ projectId }) => history.metricsOfProject(projectId),
    "comparisons.create": ({ baselineIds, candidateIds }) => history.compare(baselineIds, candidateIds),
    "budgets.list": ({ projectId }) => budgets.list(projectId),
    "budgets.create": ({ projectId, budget }) => {
      projects.get(projectId);
      return budgets.create(projectId, budget);
    },
    "budgets.update": ({ id, budget }) => budgets.update(id, budget),
    "budgets.delete": ({ id }) => {
      budgets.delete(id);
      return ok;
    },
    "budgets.evaluate": ({ sessionIds, baselineIds }) => history.evaluate(sessionIds, baselineIds),
    "exports.create": (input) => sharing.create(input),
    "archives.import": ({ projectId, base64 }) => sharing.import(projectId, base64),

    "scenarios.list": ({ projectId }) => scenarios.list(projectId),
    "scenarios.create": ({ projectId, definition }) => {
      projects.get(projectId);
      return scenarios.create(projectId, definition);
    },
    "scenarios.update": ({ id, definition }) => scenarios.update(id, definition),
    "scenarios.delete": ({ id }) => {
      scenarios.delete(id);
      return ok;
    },
    "scenarios.result": ({ sessionId }) => views.journey(sessionId),
    "scenarios.capture": async (input) => {
      assertIdle();
      await capture.start(addressOf(input));
      return ok;
    },
    "scenarios.captureStop": () => capture.stop(),
    "secrets.set": ({ name, value }) => {
      secrets.set(name, value);
      return ok;
    },
    "secrets.names": () => [...secrets.keys()].sort(),

    "rendering.get": ({ sessionId, slowFactor }) => views.rendering(sessionId, slowFactor),
    "screenshots.list": ({ sessionId }) => views.screenshots(sessionId),
    "heap.capture": async ({ sessionId, forceGc }) => ({ name: await recorder.captureHeap(sessionId, forceGc) }),
    "heap.list": ({ sessionId }) => views.heapFiles(sessionId),
    "heap.analyze": ({ sessionId, name }) => views.heap(sessionId, name),
    "heap.objects": ({ sessionId, name, constructorName }) => views.heapObjects(sessionId, name, constructorName),
    "heap.path": ({ sessionId, name, objectId }) => views.heapPath(sessionId, name, objectId),
    "heap.compare": ({ sessionId, before, after }) => views.heapDiff(sessionId, before, after),
    "heap.suspects": ({ sessionId }) => views.heapSuspects(sessionId),
    "heap.allocations": ({ sessionId }) => views.allocations(sessionId),
    "coverage.get": ({ sessionId }) => views.coverage(sessionId),
    "coverage.source": async ({ sessionId, id }) => ({ text: await views.source(sessionId, id) }),
    "coverage.importMap": ({ sessionId, id, map }) => views.importMap(sessionId, id, map),
    "resources.get": async ({ sessionId }) =>
      resourceReport({
        requests: network.list(sessionId),
        page: await views.resources(sessionId),
        cpu: await views.cpu(sessionId),
        pageUrl: (await views.manifest(sessionId))?.url ?? "",
        firstParty: settings.get().firstParty,
      }),
    "bundles.analyze": ({ sessionId, stats }) => analyzeBundle(stats, sessionId ? network.list(sessionId) : []),

    "storage.usage": () => maintenance.usage(),
    "storage.prune": ({ projectId, olderThanDays, dryRun }) => maintenance.prune(projectId, olderThanDays, dryRun),
    "storage.backup": () => maintenance.backup(),

    "browser.capabilities": () => detectBrowser(),
    "profiles.clear": async ({ projectId }) => {
      assertIdle();
      await rm(join(profilesDir, projectId), { recursive: true, force: true });
      return ok;
    },
    "telemetry.get": ({ sessionId }) => views.telemetry(sessionId),
    "network.list": ({ sessionId }) => network.list(sessionId),
    "network.export": ({ sessionId }) => ({
      fileName: `lagball-network-${sessionId}.json`,
      json: JSON.stringify({ sessionId, redacted: true, requests: network.list(sessionId) }, null, 2),
    }),
    "trace.query": ({ sessionId, resolutionMs, fromMs, toMs }) => views.trace(sessionId, resolutionMs, fromMs, toMs),
    "cpu.query": ({ sessionId, fromMs, toMs }) => views.cpu(sessionId, fromMs, toMs),
    "audits.run": ({ projectId, environmentId, path, formFactor, throttling }) => {
      assertIdle();
      const url = addressOf({ projectId, environmentId, path });
      return audits.run({ projectId, environmentId, url, formFactor, throttling });
    },
    "audits.get": ({ sessionId }) => views.audit(sessionId),
    "audits.raw": async ({ sessionId }) => ({
      fileName: `lagball-lighthouse-${sessionId}.json`,
      json: (await artifacts.read(sessionId, "lighthouse.json")).toString("utf8"),
    }),
    "findings.list": ({ sessionId }) => history.findings(sessionId),
    "issues.list": ({ sessionId }) => history.issues(sessionId),

    "debug.start": ({ projectId, environmentId, path, ...options }) => {
      assertIdle();
      return debug.start({ projectId, url: addressOf({ projectId, environmentId, path }), ...options });
    },
    "debug.stop": async () => {
      await debug.stop();
      return ok;
    },
    "debug.state": () => debug.state(),
    "debug.navigate": async ({ to }) => {
      await debug.session.navigate(to);
      return ok;
    },
    "debug.open": async ({ url }) => {
      await debug.session.open(url);
      return ok;
    },
    "debug.show": async ({ on }) => {
      await debug.session.show(on);
      return ok;
    },
    "debug.input": async (event) => {
      await debug.session.input(event);
      return ok;
    },
    "debug.conditions": async (conditions) => {
      await debug.session.apply(conditions);
      return ok;
    },
    "debug.evaluate": ({ expression, frameId }) => debug.session.evaluate(expression, frameId),
    "debug.properties": ({ objectId }) => debug.session.properties(objectId),
    "debug.clearConsole": async () => {
      await debug.session.clearConsole();
      return ok;
    },
    "dom.children": ({ id }) => debug.session.dom.children(id),
    "dom.search": ({ query }) => debug.session.dom.search(query),
    "dom.details": ({ id }) => debug.session.dom.details(id),
    "dom.setRule": async ({ range, declarations }) => {
      await debug.session.dom.setRule(range, declarations);
      return ok;
    },
    "dom.html": async ({ id }) => ({ html: await debug.session.dom.html(id) }),
    "dom.setHtml": async ({ id, html }) => {
      await debug.session.dom.setHtml(id, html);
      return ok;
    },
    "dom.highlight": async ({ id }) => {
      await debug.session.dom.highlight(id);
      return ok;
    },
    "dom.pick": async ({ on }) => {
      await debug.session.pick(on);
      return ok;
    },
    "sources.list": () => debug.session.sources.list(),
    "sources.originals": ({ scriptId }) => debug.session.sources.originals(scriptId),
    "sources.text": ({ scriptId, file }) => debug.session.sources.text(scriptId, file),
    "breakpoints.add": ({ scriptId, file, line, condition }) =>
      debug.session.sources.addBreakpoint(scriptId, file, line, condition),
    "breakpoints.remove": async ({ id }) => {
      await debug.session.sources.removeBreakpoint(id);
      return ok;
    },
    "debugger.control": async ({ action }) => {
      await debug.session.sources.control(action);
      return ok;
    },
    "debugger.pauseOn": async ({ mode }) => {
      await debug.session.sources.pauseOnExceptions(mode);
      return ok;
    },
    "application.get": () => debug.session.storage.all(),
    "application.records": ({ database, store, skip }) => debug.session.storage.records(database, store, skip),
    "application.cached": ({ cacheId, skip }) => debug.session.storage.cached(cacheId, skip),
    "application.change": async (change) => {
      await debug.session.storage.change(change);
      return ok;
    },
    "traffic.list": () => debug.session.traffic.list(),
    "traffic.get": ({ requestId }) => debug.session.traffic.get(requestId),
    "traffic.clear": () => {
      debug.session.traffic.clear();
      return ok;
    },

    "annotations.list": ({ sessionId }) => annotations.list(sessionId),
    "annotations.create": (input) => {
      sessions.get(input.sessionId);
      return annotations.create(input);
    },
    "annotations.delete": ({ id }) => {
      annotations.delete(id);
      return ok;
    },
    "settings.get": () => settings.get(),
    "settings.update": (patch) => settings.update(patch),
  });

  const router = createRouter(handlers, log);
  return {
    handle: router.handle,
    async shutdown(): Promise<void> {
      router.abortAll();
      await runs.shutdown(); // also ends a single recording
      await capture.shutdown();
      await debug.shutdown();
      await audits.shutdown();
      db.sqlite.close();
      lock.release();
    },
  };
}

export type Engine = Awaited<ReturnType<typeof createEngine>>;
