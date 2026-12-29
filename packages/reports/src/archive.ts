// The .lagball file: gzip over one JSON document. Entries are named data, never file paths to extract.
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import { LagballError } from "@lagball/contracts";
import { z } from "zod";

export const ARCHIVE_VERSION = 1;
const LIMITS = { compressed: 100 * 2 ** 20, expanded: 300 * 2 ** 20, entries: 600 };
export const ARCHIVE_FILES = [
  "session.json",
  "manifest.json",
  "telemetry.json",
  "network.json",
  "metrics.json",
  "annotations.json",
  "audit.json",
  "coverage.json",
  "resources.json",
  "journey.json",
  "trace.json",
  "profile.cpuprofile",
  "lighthouse.json",
  "screenshots.json",
] as const;
export type ArchiveFile = (typeof ARCHIVE_FILES)[number];
export type ArchivedSession = Partial<Record<ArchiveFile, string>>;

const Archive = z.strictObject({
  format: z.literal("pulse-archive"),
  version: z.number().int(),
  createdAt: z.iso.datetime(),
  entries: z
    .array(
      z.strictObject({
        session: z.number().int().min(0).max(49),
        file: z.enum(ARCHIVE_FILES),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        text: z.string(),
      }),
    )
    .max(LIMITS.entries),
});

const checksum = (text: string) => createHash("sha256").update(text).digest("hex");
const refuse = (why: string, cause?: unknown) =>
  new LagballError("invalid_input", `Cannot import this archive: ${why}`, { cause });

export async function packArchive(sessions: readonly ArchivedSession[], createdAt: string): Promise<Buffer> {
  const entries = sessions.flatMap((files, session) =>
    Object.entries(files).map(([file, text]) => ({ session, file, sha256: checksum(text), text })),
  );
  const size = entries.reduce((n, e) => n + e.text.length, 0);
  if (size > LIMITS.expanded * 0.8) {
    throw new LagballError(
      "invalid_input",
      "The selection is too large for one archive. Leave out raw files or sessions.",
    );
  }
  const json = JSON.stringify({ format: "pulse-archive", version: ARCHIVE_VERSION, createdAt, entries });
  return promisify(gzip)(json);
}

/** Everything is checked before the caller sees any of it. */
export async function unpackArchive(data: Buffer): Promise<ArchivedSession[]> {
  if (data.length > LIMITS.compressed) throw refuse("the file is larger than 100 MB");
  let raw: unknown;
  try {
    // maxOutputLength stops a small file that would expand without bound.
    raw = JSON.parse((await promisify(gunzip)(data, { maxOutputLength: LIMITS.expanded })).toString("utf8"));
  } catch (cause) {
    const tooLarge = (cause as { code?: string }).code === "ERR_BUFFER_TOO_LARGE";
    throw refuse(tooLarge ? "it expands to more than 300 MB" : "it is damaged or not a .lagball file", cause);
  }
  const version = (raw as { version?: unknown } | null)?.version;
  if (typeof version === "number" && version > ARCHIVE_VERSION) {
    throw refuse(`it uses format ${version}, and this Lagball reads up to ${ARCHIVE_VERSION}. Update Lagball.`);
  }
  const parsed = Archive.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw refuse(`${issue?.path.join(".") || "content"}: ${issue?.message}`);
  }
  const sessions: ArchivedSession[] = [];
  for (const { session, file, sha256, text } of parsed.data.entries) {
    if (checksum(text) !== sha256) throw refuse(`the checksum of ${file} does not match`);
    sessions[session] ??= {};
    const files = sessions[session];
    if (files[file] !== undefined) throw refuse(`${file} appears twice`);
    files[file] = text;
  }
  if (!sessions.length || sessions.length !== Object.keys(sessions).length) throw refuse("sessions are missing");
  if (sessions.some((s) => s["session.json"] === undefined)) throw refuse("a session has no description");
  return sessions;
}
