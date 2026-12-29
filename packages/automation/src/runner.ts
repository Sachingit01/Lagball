// Runs a journey step by step. Stops at the first failure and marks the rest as skipped.
import {
  type JourneyResult,
  LagballError,
  type Locator as LocatorSpec,
  type PageMark,
  redactText,
  type ScenarioFields,
  type Step,
} from "@lagball/contracts";
import type { FrameLocator, Locator, Page } from "playwright";
import { maskSecrets, type Secrets, secretValue } from "./secrets.ts";

export interface RunnerOptions {
  readonly page: Page;
  readonly scenario: ScenarioFields;
  readonly scenarioId: string;
  readonly revision: number;
  /** Resolves a path against the environment and refuses other origins. */
  readonly resolve: (path: string) => string;
  readonly secrets: Secrets;
  /** Milliseconds since the recording started. */
  readonly now: () => number;
  readonly marks: () => readonly PageMark[];
  /** Asked before every step. The step in progress is allowed to finish. */
  readonly cancelled: () => boolean;
  readonly screenshot: (name: string, page: Page) => Promise<void>;
  readonly heapSnapshot: (name: string, forceGc: boolean) => Promise<void>;
}

const describe = ({ by, value, name }: LocatorSpec) => `${by} "${value}"${name ? ` named "${name}"` : ""}`;

function describeStep(step: Step): string {
  if ("locators" in step) return step.locators[0] ? describe(step.locators[0]) : "";
  switch (step.action) {
    case "navigate":
      return step.path;
    case "press":
      return step.key;
    case "scroll":
      return `${step.y} px`;
    case "wait-response":
      return step.urlContains;
    case "assert-url":
      return step.contains;
    case "switch-page":
      return step.to;
    default:
      return step.name;
  }
}

function build(scope: Page | FrameLocator, { by, value, name }: LocatorSpec): Locator {
  switch (by) {
    case "role":
      return scope.getByRole(value as Parameters<Page["getByRole"]>[0], name ? { name, exact: true } : {});
    case "label":
      return scope.getByLabel(value, { exact: true });
    case "testid":
      return scope.getByTestId(value);
    case "placeholder":
      return scope.getByPlaceholder(value, { exact: true });
    case "text":
      return scope.getByText(value, { exact: true });
    case "css":
      return scope.locator(`css=${value}`);
  }
}

type Targeted = Extract<Step, { locators: unknown }>;

/** The first candidate that matches exactly one visible element. A later one succeeding is worth a warning. */
async function find(
  page: Page,
  step: Targeted,
  deadline: number,
): Promise<{ locator: Locator; warning: string | null }> {
  const scope = step.frame ? page.frameLocator(step.frame) : page;
  for (;;) {
    const seen: string[] = [];
    for (const [index, spec] of step.locators.entries()) {
      const locator = build(scope, spec).filter({ visible: true });
      const count = await locator.count();
      if (count === 1) {
        return { locator, warning: index ? `Used fallback ${describe(spec)}: ${seen.join("; ")}` : null };
      }
      seen.push(`${describe(spec)} matched ${count} elements`);
    }
    if (performance.now() > deadline) throw new LagballError("timeout", seen.join("; "));
    await page.waitForTimeout(100);
  }
}

export async function runScenario(options: RunnerOptions): Promise<JourneyResult & { readonly failed: string | null }> {
  const { scenario, resolve, secrets, now } = options;
  const { page: first } = options;
  const context = first.context();
  let page = first;
  const steps: JourneyResult["steps"] = [];
  const measures: JourneyResult["measures"] = [];
  const open = new Map<string, number>();
  const responses: { at: number; url: string }[] = [];
  const onResponse = (response: { url(): string }) => {
    responses.push({ at: performance.now(), url: response.url() });
    if (responses.length > 5000) responses.shift();
  };
  context.on("response", onResponse);
  let failed: string | null = null;
  /** Start of the latest step that can cause traffic, so a response that beat the wait step still counts. */
  let causeAt = performance.now();

  async function perform(step: Step, iteration: number): Promise<string | null> {
    const timeout = step.timeoutMs;
    const deadline = performance.now() + timeout;
    const target = async () => {
      const found = await find(page, step as Targeted, deadline);
      return { ...found, options: { timeout: Math.max(1, deadline - performance.now()) } };
    };
    switch (step.action) {
      case "navigate":
        await page.goto(resolve(step.path), { waitUntil: "load", timeout });
        return null;
      case "click": {
        const { locator, warning, options: left } = await target();
        await locator.click(left);
        return warning;
      }
      case "fill": {
        const { locator, warning, options: left } = await target();
        const value = step.secret ? secretValue(secrets, step.secret) : (step.value ?? "");
        const isSelect = await locator.evaluate((el) => el.nodeName === "SELECT");
        if (isSelect) await locator.selectOption(value, left);
        else await locator.fill(value, left);
        return warning;
      }
      case "press":
        await page.keyboard.press(step.key);
        return null;
      case "scroll":
        await page.mouse.wheel(0, step.y);
        return null;
      case "wait-visible":
      case "assert-visible":
        return (await target()).warning;
      case "assert-text": {
        const { locator, warning } = await target();
        for (;;) {
          const text = (await locator.textContent()) ?? "";
          if (text.includes(step.text)) return warning;
          if (performance.now() > deadline) throw new LagballError("timeout", `Text is "${text.trim().slice(0, 200)}"`);
          await page.waitForTimeout(100);
        }
      }
      case "wait-response":
        while (!responses.some((r) => r.at >= causeAt && r.url.includes(step.urlContains))) {
          if (performance.now() > deadline) throw new LagballError("timeout", "No matching response arrived");
          await page.waitForTimeout(50);
        }
        return null;
      case "assert-url":
        while (!page.url().includes(step.contains)) {
          if (performance.now() > deadline) throw new LagballError("timeout", `URL is ${page.url()}`);
          await page.waitForTimeout(100);
        }
        return null;
      case "switch-page": {
        if (step.to === "latest" && context.pages().length < 2) {
          await context.waitForEvent("page", { timeout });
        }
        page = step.to === "first" ? first : (context.pages().at(-1) ?? first);
        await page.bringToFront();
        await page.waitForLoadState("load", { timeout });
        return null;
      }
      case "screenshot":
        await options.screenshot(step.name, page);
        return null;
      case "heap-snapshot":
        await options.heapSnapshot(`${step.name}-${iteration + 1}`, step.forceGc);
        return null;
      case "start-measure":
        open.set(step.name, now());
        return null;
      case "stop-measure": {
        const startMs = open.get(step.name) as number; // the schema guarantees the pair
        open.delete(step.name);
        measures.push({ name: step.name, iteration, startMs, endMs: now(), longTasks: 0, longTaskExcessMs: 0 });
        return null;
      }
    }
  }

  try {
    for (let iteration = 0; iteration < scenario.iterations; iteration++) {
      for (const step of scenario.steps) {
        const entry = { id: step.id, iteration, action: step.action, target: describeStep(step), startMs: now() };
        if (failed === null && options.cancelled()) failed = "Cancelled";
        if (failed !== null) {
          steps.push({ ...entry, endMs: entry.startMs, status: "skipped", error: null, warning: null });
          continue;
        }
        if (["navigate", "click", "fill", "press", "scroll"].includes(step.action)) causeAt = performance.now();
        try {
          const warning = await perform(step, iteration);
          steps.push({ ...entry, endMs: now(), status: "passed", error: null, warning });
        } catch (error) {
          const message = maskSecrets(redactText((error as Error).message.split("\n")[0] ?? "failed"), secrets);
          failed = `Step ${scenario.steps.indexOf(step) + 1} (${step.action}) failed: ${message}`;
          steps.push({ ...entry, endMs: now(), status: "failed", error: message, warning: null });
        }
      }
    }
  } finally {
    context.off("response", onResponse);
  }
  // The page reports long tasks with a delay, so they are matched after the last step.
  await first.waitForTimeout(400).catch(() => {}); // the page may be gone, the steps are still worth keeping
  const tasks = options.marks().filter((m) => m.kind === "longtask");
  return {
    scenarioId: options.scenarioId,
    scenario: scenario.name,
    revision: options.revision,
    steps,
    failed,
    measures: measures.map((m) => {
      const inside = tasks.filter((t) => t.t / 1000 < m.endMs && (t.t + t.durationUs) / 1000 > m.startMs);
      return {
        ...m,
        longTasks: inside.length,
        longTaskExcessMs: inside.reduce((n, t) => n + Math.max(0, t.durationUs / 1000 - 50), 0),
      };
    }),
  };
}
