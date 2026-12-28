// Journeys (Phase 10): a versioned list of safe actions. No step can carry script to execute.
import { z } from "zod";
import { Id, Name, Timestamp } from "./entities.ts";

export const Locator = z.strictObject({
  by: z.enum(["role", "label", "testid", "placeholder", "text", "css"]),
  value: z.string().min(1).max(500),
  /** Accessible name, for role locators. */
  name: z.string().max(300).optional(),
});
export type Locator = z.infer<typeof Locator>;

const SecretName = z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/, "Use capitals, digits and underscores");
const base = {
  id: Id,
  timeoutMs: z.number().int().min(100).max(120_000).default(10_000),
};
const target = {
  /** Tried in order; the first that matches exactly one element is used. */
  locators: z.array(Locator).min(1).max(6),
  /** CSS selector of the iframe that holds the element. */
  frame: z.string().min(1).max(500).optional(),
};
const Label = z.string().trim().min(1).max(80);

export const Step = z.discriminatedUnion("action", [
  z.strictObject({ ...base, action: z.literal("navigate"), path: z.string().max(2048) }),
  z.strictObject({ ...base, ...target, action: z.literal("click") }),
  z.strictObject({
    ...base,
    ...target,
    action: z.literal("fill"),
    /** Exactly one of value and secret. Secrets are referenced by name and never stored. */
    value: z.string().max(2000).optional(),
    secret: SecretName.optional(),
  }),
  z.strictObject({ ...base, action: z.literal("press"), key: z.string().min(1).max(40) }),
  z.strictObject({ ...base, action: z.literal("scroll"), y: z.number().int().min(-100_000).max(100_000) }),
  z.strictObject({ ...base, ...target, action: z.literal("wait-visible") }),
  z.strictObject({ ...base, action: z.literal("wait-response"), urlContains: z.string().min(1).max(500) }),
  z.strictObject({ ...base, ...target, action: z.literal("assert-visible") }),
  z.strictObject({ ...base, ...target, action: z.literal("assert-text"), text: z.string().min(1).max(500) }),
  z.strictObject({ ...base, action: z.literal("assert-url"), contains: z.string().min(1).max(500) }),
  /** Subsequent steps use the newest page (a popup) or the first one. Only the first page is measured. */
  z.strictObject({ ...base, action: z.literal("switch-page"), to: z.enum(["latest", "first"]) }),
  z.strictObject({ ...base, action: z.literal("screenshot"), name: Label }),
  z.strictObject({ ...base, action: z.literal("start-measure"), name: Label }),
  z.strictObject({ ...base, action: z.literal("stop-measure"), name: Label }),
  /** Memory mode only. */
  z.strictObject({ ...base, action: z.literal("heap-snapshot"), name: Label, forceGc: z.boolean() }),
]);
export type Step = z.infer<typeof Step>;

export const SCENARIO_VERSION = 1;
export const ScenarioFields = z
  .strictObject({
    formatVersion: z.literal(SCENARIO_VERSION),
    name: Name,
    /** Repeats the whole list, for memory growth and warm-up studies. */
    iterations: z.number().int().min(1).max(50).default(1),
    steps: z.array(Step).min(1).max(200),
  })
  .superRefine(({ steps }, context) => {
    const issue = (index: number, message: string) =>
      context.addIssue({ code: "custom", path: ["steps", index], message });
    const open = new Set<string>();
    if (steps[0]?.action !== "navigate") issue(0, "The first step must be a navigate step");
    if (new Set(steps.map((s) => s.id)).size !== steps.length) issue(0, "Step ids must be unique");
    steps.forEach((step, index) => {
      if (step.action === "fill" && (step.value === undefined) === (step.secret === undefined)) {
        issue(index, "A fill step needs either a value or a secret name");
      }
      if (step.action === "start-measure") {
        if (open.has(step.name)) issue(index, `Measure "${step.name}" is already running`);
        open.add(step.name);
      }
      if (step.action === "stop-measure" && !open.delete(step.name))
        issue(index, `Measure "${step.name}" was not started`);
    });
    if (open.size) issue(steps.length - 1, `Measure "${[...open][0]}" is never stopped`);
  });
export type ScenarioFields = z.infer<typeof ScenarioFields>;

export const Scenario = z.object({
  id: Id,
  projectId: Id,
  /** Increases on every save, so runs of different versions are not compared silently. */
  revision: z.number().int(),
  definition: ScenarioFields,
  updatedAt: Timestamp,
});
export type Scenario = z.infer<typeof Scenario>;

export const JourneyResult = z.object({
  scenarioId: z.string(),
  scenario: z.string(),
  revision: z.number(),
  steps: z.array(
    z.object({
      id: z.string(),
      iteration: z.number(),
      action: z.string(),
      target: z.string(),
      startMs: z.number(),
      endMs: z.number(),
      status: z.enum(["passed", "failed", "skipped"]),
      error: z.string().nullable(),
      warning: z.string().nullable(),
    }),
  ),
  measures: z.array(
    z.object({
      name: z.string(),
      iteration: z.number(),
      startMs: z.number(),
      endMs: z.number(),
      /** Observed inside the segment, from the page's own entries. */
      longTasks: z.number(),
      longTaskExcessMs: z.number(),
    }),
  ),
});
export type JourneyResult = z.infer<typeof JourneyResult>;
export { SecretName };
