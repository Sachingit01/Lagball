// Exports for sharing, and import of .lagball archives.
import {
  Annotation,
  AuditSummary,
  type CommandInput,
  type CommandOutput,
  CoverageView,
  JourneyResult,
  LagballError,
  Manifest,
  Metric,
  NetworkRequest,
  PageResources,
  Screenshot,
  Session,
  Telemetry,
} from "@lagball/contracts";
import {
  type ArchivedSession,
  type ArchiveFile,
  packArchive,
  renderCsv,
  renderHar,
  renderHtml,
  renderPdf,
  unpackArchive,
} from "@lagball/reports";
import type { artifactStore } from "@lagball/storage";
import { z } from "zod";
import type { History, HistoryDeps } from "./history.ts";

interface SharingDeps extends HistoryDeps {
  readonly history: History;
  readonly artifacts: ReturnType<typeof artifactStore>;
}

const StoredManifest = Manifest.extend({ startSeconds: z.number().optional() });
/** What an archive entry must contain. Raw files are only checked to be JSON; their readers validate the rest. */
const SCHEMAS: Record<ArchiveFile, z.ZodType> = {
  "session.json": Session,
  "manifest.json": StoredManifest,
  "telemetry.json": Telemetry,
  "network.json": z.array(NetworkRequest).max(100_000),
  "metrics.json": z.array(Metric).max(1000),
  "annotations.json": z.array(Annotation).max(10_000),
  "audit.json": AuditSummary,
  "coverage.json": CoverageView,
  "resources.json": PageResources,
  "journey.json": JourneyResult,
  "trace.json": z.unknown(),
  "profile.cpuprofile": z.unknown(),
  "lighthouse.json": z.unknown(),
  "screenshots.json": z.array(Screenshot).max(1000),
};
/** Kept in SQLite rather than as artifact files. */
const IN_DATABASE: readonly ArchiveFile[] = ["session.json", "network.json", "metrics.json", "annotations.json"];
const DEFAULT_ARTIFACTS: readonly ArchiveFile[] = [
  "manifest.json",
  "telemetry.json",
  "audit.json",
  "coverage.json",
  "resources.json",
  "journey.json",
];

export function createSharing(deps: SharingDeps) {
  const { artifacts, sessions, network, metrics, annotations, history, views } = deps;

  async function archived(id: string, raw: readonly string[]): Promise<ArchivedSession> {
    const files: ArchivedSession = {
      "session.json": JSON.stringify(await history.finished(id)),
      "network.json": JSON.stringify(network.list(id)),
      "metrics.json": JSON.stringify(metrics.bySession(id).map(({ sessionId: _, ...metric }) => metric)),
      "annotations.json": JSON.stringify(annotations.list(id)),
    };
    const stored = new Set(artifacts.list(id).map((a) => a.name));
    for (const name of [...DEFAULT_ARTIFACTS, ...(raw as ArchiveFile[])]) {
      if (stored.has(name)) files[name] = (await artifacts.read(id, name)).toString("utf8");
    }
    return files;
  }

  function validated(files: ArchivedSession): Partial<Record<ArchiveFile, unknown>> {
    return Object.fromEntries(
      Object.entries(files).map(([name, text]) => {
        let value: unknown;
        try {
          value = JSON.parse(text);
        } catch (cause) {
          throw new LagballError("invalid_input", `Cannot import this archive: ${name} is not JSON`, { cause });
        }
        const parsed = SCHEMAS[name as ArchiveFile].safeParse(value);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          throw new LagballError(
            "invalid_input",
            `Cannot import this archive: ${name}, ${issue?.path.join(".")}: ${issue?.message}`,
          );
        }
        return [name, parsed.data];
      }),
    );
  }

  return {
    async create({
      sessionIds,
      baselineIds,
      format,
      raw,
    }: CommandInput<"exports.create">): Promise<CommandOutput<"exports.create">> {
      const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
      const file = (extension: string, mimeType: string, data: Buffer, contents: string[]) => ({
        fileName: `lagball-${format === "lagball" ? "sessions" : "report"}-${stamp}.${extension}`,
        mimeType,
        base64: data.toString("base64"),
        bytes: data.length,
        contents,
      });
      const never = "Not included: cookies, request and response bodies, input values, source code, heap snapshots";
      if (format === "lagball") {
        const ids = [...new Set([...baselineIds, ...sessionIds])];
        const files: ArchivedSession[] = [];
        for (const id of ids) files.push(await archived(id, raw));
        return file("lagball", "application/gzip", await packArchive(files, new Date().toISOString()), [
          `${ids.length} session(s): settings, metrics, page entries, console text, request list and annotations`,
          "Sensitive URL parameters and known token patterns are redacted. Review names, paths and console text",
          raw.length
            ? `Raw files you selected: ${raw.join(", ")}. They can hold private content and are not redacted`
            : "No raw traces, profiles, reports or screenshots",
          never,
        ]);
      }
      if (raw.length) throw new LagballError("invalid_input", "Raw files can only go into a .lagball archive");
      if (format === "har") {
        const [id, ...others] = sessionIds;
        const manifest = id && (await views.manifest(id));
        if (!id || others.length) throw new LagballError("invalid_input", "A HAR file holds exactly one session");
        if (!manifest) throw new LagballError("invalid_input", "This session has no recorded requests");
        if (!manifest.startedAt) {
          throw new LagballError("unsupported", "This older recording has no wall-clock start, which HAR requires");
        }
        const { json, omitted } = renderHar({
          requests: network.list(id),
          startedAt: manifest.startedAt,
          pageUrl: manifest.url,
          browser: manifest.browser,
        });
        return file("har", "application/json", Buffer.from(json), [
          "Requests with redacted URLs, caching headers and timings",
          `${omitted} request(s) without complete timing data were left out`,
          never,
        ]);
      }
      const report = await history.report(sessionIds, baselineIds);
      const contents = [
        `${report.sessions.length} session(s): settings, metrics${report.comparison ? ", comparison" : ""}, budgets and findings`,
        "The URLs of the largest requests. Sensitive parameters are redacted by name, so review them",
        never,
      ];
      switch (format) {
        case "json":
          return file("json", "application/json", Buffer.from(JSON.stringify(report, null, 2)), contents);
        case "csv":
          return file("csv", "text/csv", Buffer.from(renderCsv(report)), ["One row per session and metric", never]);
        case "html":
          return file("html", "text/html", Buffer.from(renderHtml(report)), contents);
        case "pdf":
          return file("pdf", "application/pdf", await renderPdf(renderHtml(report)), contents);
      }
    },

    async import(projectId: string, base64: string): Promise<Session[]> {
      deps.projects.get(projectId);
      const unpacked = (await unpackArchive(Buffer.from(base64, "base64"))).map(validated);
      const created: string[] = [];
      try {
        for (const files of unpacked) {
          const source = files["session.json"] as Session;
          if (!["completed", "failed"].includes(source.state)) {
            throw new LagballError("invalid_input", "Cannot import this archive: a session in it is not finished");
          }
          // New ids, so an import can never replace or join existing data.
          const { id } = sessions.create({
            projectId,
            environmentId: null,
            kind: source.kind,
            label: `Imported: ${source.label}`.slice(0, 200),
            release: source.release,
            createdAt: source.createdAt,
          });
          created.push(id);
          for (const [name, value] of Object.entries(files)) {
            if (!IN_DATABASE.includes(name as ArchiveFile)) await artifacts.write(id, name, JSON.stringify(value));
          }
          network.replace(id, (files["network.json"] ?? []) as NetworkRequest[]);
          metrics.replace(id, (files["metrics.json"] ?? []) as Metric[]);
          for (const { id: _, ...annotation } of (files["annotations.json"] ?? []) as Annotation[]) {
            annotations.create({ ...annotation, sessionId: id });
          }
          sessions.update(id, { conditions: source.conditions });
          sessions.setState(id, source.state);
        }
      } catch (error) {
        for (const id of created) {
          sessions.setState(id, "failed");
          sessions.delete(id);
          await artifacts.deleteSession(id);
        }
        throw error;
      }
      return created.map(sessions.get);
    },
  };
}
