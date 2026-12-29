// Read models over stored artifacts. Parsed traces, profiles and heaps are cached for the last use only.

import { parseSourceMap, splitBySource } from "@lagball/analysis";
import {
  type AllocationSite,
  AuditSummary,
  CoverageView,
  type CpuView,
  type HeapDiff,
  type HeapObject,
  type HeapView,
  JourneyResult,
  LagballError,
  type LeakSuspect,
  Manifest,
  PageResources,
  type RenderingView,
  Screenshot,
  Telemetry,
  type TraceView,
} from "@lagball/contracts";
import type { artifactStore } from "@lagball/storage";
import {
  aggregateCpu,
  allocationSites,
  decodeProfile,
  diffHeaps,
  type FrameIndex,
  type GroupTotals,
  groupTotals,
  type HeapIndex,
  heapObjects,
  heapPath,
  heapView,
  indexFrames,
  indexHeap,
  indexTrace,
  leakSuspects,
  queryTrace,
  renderingView,
  type TraceIndex,
} from "@lagball/trace-engine";
import { z } from "zod";

interface ViewDeps {
  readonly artifacts: ReturnType<typeof artifactStore>;
}

const StoredManifest = Manifest.extend({ startSeconds: z.number().optional() });

export function createViews({ artifacts }: ViewDeps) {
  let traceCache: { id: string; index: TraceIndex; frames: FrameIndex | null } | undefined;
  let cpuCache: { id: string; samples: ReturnType<typeof decodeProfile> } | undefined;
  /** Two entries, because a comparison needs both. */
  const heaps = new Map<string, HeapIndex>();

  const file = (id: string, name: string) => artifacts.list(id).find((a) => a.name === name);
  const text = async (id: string, name: string) => (await artifacts.read(id, name)).toString("utf8");
  async function readJson<T>(id: string, name: string, schema: z.ZodType<T>): Promise<T | null> {
    try {
      return schema.parse(JSON.parse(await text(id, name)));
    } catch (error) {
      if (error instanceof LagballError && error.code === "not_found") return null;
      throw error;
    }
  }
  const manifest = (id: string) => readJson(id, "manifest.json", StoredManifest);
  const telemetry = (id: string) => readJson(id, "telemetry.json", Telemetry);
  const coverage = (id: string) => readJson(id, "coverage.json", CoverageView);

  async function startSeconds(id: string): Promise<number> {
    const start = (await manifest(id))?.startSeconds;
    if (start === undefined) throw new LagballError("storage", "Session has no clock anchor");
    return start;
  }

  async function traceOf(id: string) {
    if (!file(id, "trace.json")) return null;
    if (traceCache?.id !== id) {
      const json = await text(id, "trace.json");
      const start = await startSeconds(id);
      // Compositor frame events are only requested in the rendering mode.
      const frames = (await manifest(id))?.config.mode === "rendering" ? indexFrames(json, start) : null;
      traceCache = { id, index: indexTrace(json, start), frames };
    }
    return traceCache;
  }

  async function heap(id: string, name: string): Promise<HeapIndex> {
    const key = `${id}/${name}`;
    const index = heaps.get(key) ?? indexHeap(await text(id, name));
    heaps.delete(key);
    heaps.set(key, index);
    for (const oldest of [...heaps.keys()].slice(0, -2)) heaps.delete(oldest);
    return index;
  }

  return {
    manifest,
    telemetry,
    coverage,
    audit: (id: string) => readJson(id, "audit.json", AuditSummary),
    /** The unredacted report of Lighthouse. Imported sessions can come without it. */
    auditReport: async (id: string) => (file(id, "lighthouse.json") ? text(id, "lighthouse.json") : null),
    journey: (id: string) => readJson(id, "journey.json", JourneyResult),
    resources: (id: string) => readJson(id, "resources.json", PageResources),
    screenshots: (id: string) => readJson(id, "screenshots.json", z.array(Screenshot)),
    /** Drops cached data of a session that was deleted. */
    forget(id: string): void {
      if (traceCache?.id === id) traceCache = undefined;
      if (cpuCache?.id === id) cpuCache = undefined;
      for (const key of heaps.keys()) if (key.startsWith(id)) heaps.delete(key);
    },
    async trace(id: string, resolutionMs: number, fromMs?: number, toMs?: number): Promise<TraceView | null> {
      const trace = await traceOf(id);
      return trace && queryTrace(trace.index, fromMs ?? 0, toMs ?? trace.index.endMs, resolutionMs);
    },
    async rendering(id: string, slowFactor: number): Promise<RenderingView | null> {
      const trace = await traceOf(id);
      if (!trace?.frames) return null;
      return renderingView(trace.frames, trace.index, (await telemetry(id))?.marks ?? [], slowFactor);
    },
    async cpu(id: string, fromMs?: number, toMs?: number): Promise<CpuView | null> {
      if (!file(id, "profile.cpuprofile")) return null;
      if (cpuCache?.id !== id) {
        const profile = JSON.parse(await text(id, "profile.cpuprofile"));
        cpuCache = { id, samples: decodeProfile(profile, await startSeconds(id)) };
      }
      return aggregateCpu(cpuCache.samples, fromMs, toMs);
    },
    heapFiles: (id: string) =>
      artifacts
        .list(id)
        .filter((a) => a.name.endsWith(".heapsnapshot"))
        .map(({ name, bytes }) => ({ name, bytes }))
        .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })),
    async heap(id: string, name: string): Promise<HeapView> {
      return heapView(await heap(id, name), name, file(id, name)?.bytes ?? 0);
    },
    async heapObjects(id: string, name: string, constructorName: string): Promise<HeapObject[]> {
      return heapObjects(await heap(id, name), constructorName);
    },
    async heapPath(id: string, name: string, objectId: number) {
      return heapPath(await heap(id, name), objectId);
    },
    async heapDiff(id: string, before: string, after: string): Promise<HeapDiff> {
      return diffHeaps(await heap(id, before), await heap(id, after));
    },
    async heapSuspects(id: string): Promise<LeakSuspect[]> {
      const totals: GroupTotals[] = [];
      // One after the other: a snapshot can fill hundreds of megabytes while it is read.
      for (const { name } of this.heapFiles(id)) totals.push(groupTotals(await heap(id, name)));
      return leakSuspects(totals);
    },
    async allocations(id: string): Promise<AllocationSite[] | null> {
      return file(id, "allocations.json") ? allocationSites(await text(id, "allocations.json")) : null;
    },
    async source(id: string, entryId: string): Promise<string> {
      const source = (await readJson(id, "sources.json", z.record(z.string(), z.string())))?.[entryId];
      if (source === undefined) throw new LagballError("not_found", "Source text was not captured for this file");
      return source;
    },
    async importMap(id: string, entryId: string, map: string): Promise<CoverageView> {
      const view = await coverage(id);
      const entry = view?.entries.find((e) => e.id === entryId);
      if (!view || !entry) throw new LagballError("not_found", "Coverage entry not found");
      const originals = splitBySource(await this.source(id, entryId), parseSourceMap(map), entry.used).slice(0, 5000);
      const next = { ...view, entries: view.entries.map((e) => (e === entry ? { ...e, originals } : e)) };
      await artifacts.write(id, "coverage.json", JSON.stringify(next));
      return next;
    },
  };
}

export type Views = ReturnType<typeof createViews>;
