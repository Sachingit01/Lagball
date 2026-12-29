// Drizzle view of the tables created in migrations.ts.
import type { BudgetFields, ScenarioFields } from "@lagball/contracts";
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const stamps = { createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull() };

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  ...stamps,
});
export const environments = sqliteTable("environments", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull(),
  ...stamps,
});
export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  environmentId: text("environment_id"),
  kind: text("kind", { enum: ["recording", "audit"] }).notNull(),
  state: text("state", {
    enum: ["created", "preparing", "recording", "stopping", "processing", "completed", "failed", "cancelled"],
  }).notNull(),
  label: text("label").notNull(),
  release: text("release").notNull(),
  pinned: integer("pinned", { mode: "boolean" }).notNull(),
  groupId: text("group_id"),
  variant: text("variant", { enum: ["baseline", "candidate"] }),
  conditions: text("conditions", { mode: "json" }).$type<Record<string, string>>(),
  ...stamps,
});
export const artifacts = sqliteTable("artifacts", {
  sessionId: text("session_id").notNull(),
  name: text("name").notNull(),
  sha256: text("sha256").notNull(),
  bytes: integer("bytes").notNull(),
  createdAt: text("created_at").notNull(),
});
export const settings = sqliteTable("settings", { key: text("key").primaryKey(), value: text("value").notNull() });
export const networkRequests = sqliteTable("network_requests", {
  sessionId: text("session_id").notNull(),
  id: text("id").notNull(),
  startMs: real("start_ms").notNull(),
  url: text("url").notNull(),
  type: text("type").notNull(),
  status: integer("status"),
  data: text("data").notNull(),
});
export const annotations = sqliteTable("annotations", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  startMs: real("start_ms").notNull(),
  endMs: real("end_ms").notNull(),
  text: text("text").notNull(),
});
export const runGroups = sqliteTable("run_groups", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["repeat", "experiment"] }).notNull(),
  variable: text("variable"),
  createdAt: text("created_at").notNull(),
});
export const sessionMetrics = sqliteTable("session_metrics", {
  sessionId: text("session_id").notNull(),
  name: text("name").notNull(),
  value: real("value").notNull(),
  unit: text("unit", { enum: ["ms", "bytes", "count", "score", "ratio"] }).notNull(),
  basis: text("basis", { enum: ["measured", "modelled"] }).notNull(),
});
export const budgets = sqliteTable("budgets", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  data: text("data", { mode: "json" }).$type<BudgetFields>().notNull(),
});
export const scenarios = sqliteTable("scenarios", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull(),
  revision: integer("revision").notNull(),
  definition: text("definition", { mode: "json" }).$type<ScenarioFields>().notNull(),
  updatedAt: text("updated_at").notNull(),
});
