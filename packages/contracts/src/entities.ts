import { z } from "zod";

export const SCHEMA_VERSION = 1;

export const Id = z.uuid();
export const Timestamp = z.iso.datetime();
export const Name = z.string().trim().min(1).max(120);

export const HttpUrl = z
  .url({ protocol: /^https?$/ })
  .max(2048)
  .refine((value) => {
    const url = new URL(value);
    return url.username === "" && url.password === "";
  }, "URL must not embed credentials");

export const Project = z.object({
  id: Id,
  name: Name,
  description: z.string().max(2000),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Project = z.infer<typeof Project>;

export const Environment = z.object({
  id: Id,
  projectId: Id,
  name: Name,
  baseUrl: HttpUrl,
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Environment = z.infer<typeof Environment>;

export const SessionState = z.enum([
  "created",
  "preparing",
  "recording",
  "stopping",
  "processing",
  "completed",
  "failed",
  "cancelled",
]);
export type SessionState = z.infer<typeof SessionState>;

export const Session = z.object({
  id: Id,
  projectId: Id,
  environmentId: Id.nullable(),
  kind: z.enum(["recording", "audit"]),
  state: SessionState,
  label: z.string().max(200),
  /** Release name or Git hash typed by the user. */
  release: z.string().max(200),
  /** Pinned sessions are offered as the baseline. */
  pinned: z.boolean(),
  groupId: Id.nullable(),
  variant: z.enum(["baseline", "candidate"]).nullable(),
  /** Everything that must match before two sessions can be compared. Null until the session finishes. */
  conditions: z.record(z.string(), z.string()).nullable(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Session = z.infer<typeof Session>;

export const Settings = z.object({
  theme: z.enum(["dark", "light"]),
  /** Persisted dock layout; validated by the renderer before use. */
  layout: z.unknown().nullable(),
  /** Domains treated as first party in addition to the recorded host. */
  firstParty: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9.-]+$/)
        .max(253),
    )
    .max(50),
  /** Warn when stored data exceeds this size. */
  storageWarnGb: z.number().min(0.1).max(1000),
});
export type Settings = z.infer<typeof Settings>;

export const Annotation = z.object({
  id: Id,
  sessionId: Id,
  startMs: z.number(),
  endMs: z.number(),
  text: z.string().trim().min(1).max(500),
});
export type Annotation = z.infer<typeof Annotation>;
