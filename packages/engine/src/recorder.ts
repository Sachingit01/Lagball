// One recording at a time: state transitions, collectors, artifacts and teardown.

import { cpus, platform, release, totalmem } from "node:os";
import { join } from "node:path";
import { maskJson, maskSecrets, runScenario, type Secrets } from "@lagball/automation";
import { launchBrowser, type ManagedBrowser } from "@lagball/browser-manager";
import {
  captureHeap,
  createNetworkCollector,
  createTelemetryCollector,
  monotonicSeconds,
  pageResources,
  startHeavy,
  startScreencast,
} from "@lagball/collectors";
import {
  type CaptureConfig,
  LagballError,
  type LagballEvent,
  type Manifest,
  redactText,
  redactUrl,
  type Scenario,
  type Screenshot,
  type Session,
  type SessionState,
} from "@lagball/contracts";
import type { artifactStore, networkRepository, sessionRepository } from "@lagball/storage";
import type { Logger } from "pino";

export interface RecorderDeps {
  readonly sessions: ReturnType<typeof sessionRepository>;
  readonly artifacts: ReturnType<typeof artifactStore>;
  readonly network: ReturnType<typeof networkRepository>;
  readonly profilesDir: string;
  readonly secrets: Secrets;
  /** Derives metrics and conditions from the stored files, before the session is reported as finished. */
  readonly summarize: (sessionId: string) => Promise<void>;
  readonly emit: (event: LagballEvent) => void;
  readonly log: Logger;
}

export interface StartInput {
  readonly projectId: string;
  readonly environmentId: string;
  readonly baseUrl: string;
  readonly path: string;
  readonly label: string;
  readonly config: CaptureConfig;
  readonly scenario?: Scenario | undefined;
  readonly groupId?: string;
  readonly variant?: "baseline" | "candidate" | null;
}

type StopReason = Manifest["stopReason"];
type StoredManifest = Manifest & { startSeconds?: number | undefined };

/** How much of a running recording an engine crash can lose. */
const CHECKPOINT_MS = 5_000;
const MAX_SNAPSHOT_BYTES = 256 * 2 ** 20;

export const describeHost = (): Manifest["host"] => ({
  os: `${platform()} ${release()}`,
  cpu: cpus()[0]?.model ?? "unknown",
  cores: cpus().length,
  memoryGiB: Math.round(totalmem() / 2 ** 30),
});

const NEXT: Record<SessionState, readonly SessionState[]> = {
  created: ["preparing", "cancelled", "failed"],
  preparing: ["recording", "cancelled", "failed"],
  recording: ["stopping", "cancelled", "failed"],
  stopping: ["processing", "cancelled", "failed"],
  processing: ["completed", "cancelled", "failed"],
  completed: [],
  failed: [],
  cancelled: [],
};

export function assertTransition(from: SessionState, to: SessionState): void {
  if (!NEXT[from].includes(to)) throw new LagballError("conflict", `A ${from} session cannot become ${to}`);
}

export function resolveTarget(baseUrl: string, path: string): string {
  const url = new URL(path, baseUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new LagballError("invalid_input", "Only http(s) URLs can be recorded");
  if (url.username || url.password) throw new LagballError("invalid_input", "URL must not embed credentials");
  if (url.origin !== new URL(baseUrl).origin) {
    throw new LagballError(
      "invalid_input",
      "The path must stay on the environment's origin. Add another environment for other sites.",
    );
  }
  return url.toString();
}

/** Refuses a journey that cannot succeed, or that would write a secret to disk, before a browser opens. */
export function assertRunnable({ scenario, config, baseUrl }: StartInput, secrets: Secrets): void {
  const steps = scenario?.definition.steps ?? [];
  const refuse = (why: string) => {
    throw new LagballError("invalid_input", why);
  };
  for (const step of steps) if (step.action === "navigate") resolveTarget(baseUrl, step.path);
  const used = steps.flatMap((s) => (s.action === "fill" && s.secret ? [s.secret] : []));
  const missing = used.filter((name) => !secrets.has(name));
  if (missing.length) refuse(`Set these secrets first: ${[...new Set(missing)].join(", ")}`);
  if (steps.some((s) => s.action === "heap-snapshot")) {
    if (config.mode !== "memory") refuse("Heap snapshot steps need the memory mode");
    if (used.length) refuse("A journey that fills secrets cannot take heap snapshots, because they would contain them");
  }
  if (steps.some((s) => s.action === "screenshot") && !config.screenshots) {
    refuse("Turn on screenshots to run a journey with screenshot steps");
  }
}

const withTimeout = <T>(work: Promise<T>, ms: number, what: string): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new LagballError("timeout", `${what} took longer than ${ms / 1000} s`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};
const firstLine = (error: unknown) => redactText((error as Error).message.split("\n")[0] ?? "unknown error");

interface Active {
  readonly id: string;
  readonly done: Promise<void>;
  readonly config: CaptureConfig;
  stop(reason: StopReason): void;
  /** Available while the page is being recorded. */
  snapshot?: ((name: string, forceGc: boolean) => Promise<string>) | undefined;
}

export function createRecorder(deps: RecorderDeps) {
  let active: Active | undefined;

  function move(id: string, state: SessionState): Session {
    assertTransition(deps.sessions.get(id).state, state);
    const session = deps.sessions.setState(id, state);
    deps.emit({ type: "session.changed", session });
    return session;
  }

  /** Every JSON file goes through here, so no secret a journey typed can reach the disk. */
  const store = (id: string, name: string, value: unknown) =>
    deps.artifacts.write(id, name, JSON.stringify(maskJson(value, deps.secrets)));

  async function run(
    id: string,
    input: StartInput,
    requested: Promise<StopReason>,
    cancelled: () => boolean,
  ): Promise<void> {
    const { config, scenario } = input;
    const first = scenario?.definition.steps[0];
    const url = resolveTarget(input.baseUrl, first?.action === "navigate" ? first.path : input.path);
    const partial: string[] = [];
    let browser: ManagedBrowser | undefined;
    let ticker: NodeJS.Timeout | undefined;
    let saver: NodeJS.Timeout | undefined;
    let limit: NodeJS.Timeout | undefined;
    let saving: Promise<void> = Promise.resolve();
    let snapshots: Promise<unknown> = Promise.resolve();
    let journey: ReturnType<typeof runScenario> | undefined;
    let journeyEnded = false;
    let startSeconds: number | undefined;
    let startedAt = Date.now();
    const checkCancelled = () => {
      if (cancelled()) throw new LagballError("cancelled", "Cancelled");
    };
    const manifest = (stopReason: StopReason, notes: readonly string[], durationMs: number): StoredManifest => ({
      url: redactUrl(url),
      config,
      browser: { product: browser?.product ?? "", version: browser?.version ?? "" },
      host: describeHost(),
      targets: browser?.targets() ?? [],
      partial: [...notes],
      stopReason,
      durationMs,
      startedAt: new Date(startedAt).toISOString(),
      startSeconds, // keeps periodically saved data readable
    });
    /** Ends everything that still writes files, in the order that lets each of them finish. */
    const settle = async () => {
      journeyEnded = true;
      clearInterval(ticker);
      clearInterval(saver);
      clearTimeout(limit);
      if (active) active.snapshot = undefined;
      await browser?.close();
      await Promise.allSettled([journey, saving, snapshots]);
    };

    try {
      move(id, "preparing");
      browser = await launchBrowser({ config, profileDir: join(deps.profilesDir, input.projectId) });
      const { context, page, cdp } = browser;
      checkCancelled();
      const telemetry = await createTelemetryCollector(context, page, cdp, config.mode === "lightweight");
      const network = createNetworkCollector(cdp);
      await browser.applyThrottling();
      if (config.cache === "warm") {
        await page.goto(url, { waitUntil: "load", timeout: 60_000 });
        await page.goto("about:blank");
      }
      checkCancelled();
      const heavy = await startHeavy(cdp, config);
      const start = (await monotonicSeconds(cdp)).seconds;
      startedAt = Date.now();
      startSeconds = start;
      const now = () => Date.now() - startedAt;
      const screencast = config.screenshots ? await startScreencast(cdp, start) : undefined;
      const stepImages: Screenshot[] = [];
      network.begin();
      telemetry.begin(start);
      move(id, "recording");

      const takeSnapshot = (label: string, forceGc: boolean): Promise<string> => {
        const safe = label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 40);
        const name = `heap-${Math.round(now())}-${safe || "snapshot"}.heapsnapshot`;
        const work = deps.artifacts
          .writeStream(id, name, MAX_SNAPSHOT_BYTES, (write) => captureHeap(cdp, forceGc, write))
          .then(() => name);
        snapshots = Promise.allSettled([snapshots, work]);
        return work;
      };
      if (active) active.snapshot = takeSnapshot;

      const publish = () => {
        const batch = telemetry.drain();
        const counts = network.model.counts();
        deps.emit({
          type: "live",
          sessionId: id,
          elapsedMs: now(),
          requests: counts.requests,
          failedRequests: counts.failed,
          dropped: counts.dropped,
          ...batch,
        });
      };
      ticker = setInterval(publish, 250);

      // Heavy data lives in the browser until stop, so only telemetry and requests can be saved early.
      const saveRequests = () => deps.network.replace(id, maskJson(network.model.snapshot(start), deps.secrets));
      const checkpoint = async () => {
        const note = "recording was interrupted; data ends at the last periodic save";
        saveRequests();
        await store(id, "telemetry.json", telemetry.snapshot());
        await store(id, "manifest.json", manifest("crash", [note], now()));
      };
      // Chained so saves never overlap each other or the final write.
      const save = () => {
        saving = saving.then(checkpoint).catch((error) => {
          deps.log.error({ sessionId: id, err: error }, "periodic save failed");
          if (!partial.includes("a periodic save failed")) partial.push("a periodic save failed");
        });
      };
      save();
      saver = setInterval(save, CHECKPOINT_MS);

      const pending = new Promise<never>(() => {});
      const { gone } = browser;
      let work: Promise<StopReason>;
      if (scenario) {
        journey = runScenario({
          page,
          scenario: scenario.definition,
          scenarioId: scenario.id,
          revision: scenario.revision,
          resolve: (path) => resolveTarget(input.baseUrl, path),
          secrets: deps.secrets,
          now,
          marks: () => telemetry.snapshot().marks,
          cancelled: () => journeyEnded || cancelled(),
          async screenshot(label, target) {
            const image = await target.screenshot({ type: "jpeg", quality: 60, scale: "css" });
            const { width, height } = target.viewportSize() ?? { width: 0, height: 0 };
            stepImages.push({ atMs: now(), width, height, jpegBase64: image.toString("base64"), label });
          },
          async heapSnapshot(label, forceGc) {
            await takeSnapshot(label, forceGc);
          },
        });
        work = journey.then(() => "scenario");
      } else {
        // A navigation error ends the recording as failed; a slow page does not.
        work = page.goto(url, { waitUntil: "commit", timeout: config.maxDurationSec * 1000 }).then(
          () => pending,
          async (error: Error) => {
            // A page that dies while loading fails its navigation first and is reported as gone a moment later.
            // The wait also lets the events of the failed request arrive before the browser is closed.
            const reason = await Promise.race([gone, new Promise<null>((resolve) => setTimeout(resolve, 500, null))]);
            if (reason) return reason;
            partial.push(`navigation failed: ${firstLine(error)}`);
            return "error";
          },
        );
      }
      const expired = new Promise<StopReason>((resolve) => {
        limit = setTimeout(() => resolve("duration"), config.maxDurationSec * 1000);
      });
      const stopReason = await Promise.race([requested, expired, gone, work]);
      journeyEnded = true;
      clearTimeout(limit);
      clearInterval(ticker);
      clearInterval(saver);
      await saving;
      checkCancelled();

      move(id, "stopping");
      const alive = stopReason !== "browser-closed" && stopReason !== "crash";
      let captured: { readonly files: Readonly<Record<string, Buffer>>; readonly partial: string | null } | undefined;
      let resources: Awaited<ReturnType<typeof pageResources>> | undefined;
      let images: Awaited<ReturnType<NonNullable<typeof screencast>["stop"]>> | undefined;
      if (alive) {
        await telemetry.flush().catch(() => partial.push("final page entries could not be read"));
        captured = await heavy?.stop();
        images = await screencast?.stop();
        // Last, so that reading the document is not part of any measurement.
        if (stopReason !== "error") {
          resources = await withTimeout(pageResources(page), 10_000, "Reading the document").catch((error) => {
            partial.push(`DOM, image and font details are missing: ${firstLine(error)}`);
            return undefined;
          });
        }
      } else {
        partial.push(`${stopReason}: final page entries${heavy ? ` and ${config.mode} data` : ""} were lost`);
      }
      checkCancelled();
      const durationMs = now();
      publish();
      network.end();
      const data = telemetry.stop();
      const { targets, product, version } = browser;
      const seen = targets();
      await settle();
      browser = undefined;

      move(id, "processing");
      const counts = network.model.counts();
      if (counts.dropped) partial.push(`${counts.dropped} requests exceeded the capture limit`);
      if (data.dropped) partial.push(`${data.dropped} telemetry items were dropped`);
      if (captured?.partial) partial.push(captured.partial);
      if (images?.missed) partial.push(`${images.missed} screenshots exceeded the capture limit`);
      const { failed = null, ...result } = (await journey) ?? {};
      if (failed !== null && stopReason === "scenario") partial.push(`journey: ${failed}`);
      const unfinished = scenario !== undefined && stopReason !== "scenario";
      if (unfinished) partial.push(`journey did not finish (${stopReason}, limit ${config.maxDurationSec} s)`);

      saveRequests();
      await store(id, "telemetry.json", data);
      for (const [name, file] of Object.entries(captured?.files ?? {})) {
        if (deps.secrets.size) await store(id, name, JSON.parse(file.toString("utf8")));
        else await deps.artifacts.write(id, name, file);
      }
      if (config.screenshots) {
        const all = [...(images?.images ?? []), ...stepImages].sort((a, b) => a.atMs - b.atMs);
        await deps.artifacts.write(id, "screenshots.json", JSON.stringify(all));
      }
      if (resources) await store(id, "resources.json", resources);
      if (journey) await store(id, "journey.json", result);
      const final = { ...manifest(stopReason, partial, durationMs), browser: { product, version }, targets: seen };
      await store(id, "manifest.json", final);
      await deps.summarize(id);
      checkCancelled();
      const complete = scenario
        ? stopReason === "scenario" && failed === null
        : stopReason === "user" || stopReason === "duration";
      move(id, complete ? "completed" : "failed");
    } catch (error) {
      const failed = manifest("error", [...partial, maskSecrets(firstLine(error), deps.secrets)], 0);
      await settle();
      browser = undefined;
      if (cancelled()) {
        deps.network.replace(id, []);
        await deps.artifacts.deleteSession(id);
        move(id, "cancelled");
        return;
      }
      deps.log.error({ sessionId: id, err: error }, "recording failed");
      try {
        await store(id, "manifest.json", failed);
        await deps.summarize(id);
      } catch (cause) {
        // With a full disk the reason cannot be stored either. The session must still end.
        deps.log.error({ sessionId: id, err: cause }, "could not store why the recording failed");
      }
      move(id, "failed");
    }
  }

  return {
    get activeId(): string | undefined {
      return active?.id;
    },
    start(input: StartInput): { session: Session; done: Promise<void> } {
      if (active) throw new LagballError("conflict", "Another recording is already running");
      assertRunnable(input, deps.secrets);
      resolveTarget(input.baseUrl, input.path);
      const { projectId, environmentId, label, groupId = null, variant = null } = input;
      const session = deps.sessions.create({ projectId, environmentId, label, kind: "recording", groupId, variant });
      let cancelled = false;
      const { promise: requested, resolve } = Promise.withResolvers<StopReason>();
      const { promise: done, resolve: finish } = Promise.withResolvers<void>();
      active = {
        id: session.id,
        done,
        config: input.config,
        stop(reason) {
          if (reason === "cancelled") cancelled = true;
          resolve(reason);
        },
      };
      run(session.id, input, requested, () => cancelled)
        .catch((error) => deps.log.error({ sessionId: session.id, err: error }, "recording teardown failed"))
        .finally(() => {
          active = undefined;
          finish();
        });
      return { session, done };
    },
    async captureHeap(id: string, forceGc: boolean): Promise<string> {
      if (active?.id !== id || !active.snapshot) throw new LagballError("conflict", "This session is not recording");
      if (active.config.mode !== "memory") throw new LagballError("conflict", "Heap snapshots need the memory mode");
      if (deps.secrets.size) {
        throw new LagballError("conflict", "Secrets are set in this run of Lagball, and a snapshot could contain them");
      }
      return active.snapshot("manual", forceGc);
    },
    /** Stop keeps the data; cancel discards it. Repeated calls have no further effect. */
    stop(id: string): void {
      if (active?.id === id) active.stop("user");
      else deps.sessions.get(id);
    },
    cancel(id: string): void {
      if (active?.id === id) active.stop("cancelled");
      else deps.sessions.get(id);
    },
    async shutdown(): Promise<void> {
      // Quitting keeps what was captured; the session is marked failed because it was cut short.
      active?.stop("shutdown");
      await active?.done;
    },
  };
}
