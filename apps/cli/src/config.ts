// lagball.config.json: a versioned description of what to measure. Flags override single values.
import { readFile } from "node:fs/promises";
import { BudgetFields, CaptureConfig, DEFAULT_CAPTURE, HttpUrl, Name, ScenarioFields } from "@lagball/contracts";
import { z } from "zod";

export const CONFIG_VERSION = 1;
export const REPORT_FORMATS = ["html", "pdf", "json", "csv", "lagball"] as const;

const uniqueNames = (list: readonly { name: string }[]) => new Set(list.map((x) => x.name)).size === list.length;

export const Config = z.strictObject({
  version: z.literal(CONFIG_VERSION),
  project: Name,
  baseUrl: HttpUrl,
  /** Used when no scenario is defined. */
  path: z.string().max(2048).default("/"),
  /** Anything left out keeps the default, except that the CLI records headless. */
  capture: CaptureConfig.partial().default({}),
  runs: z.number().int().min(1).max(20).default(3),
  scenarios: z.array(ScenarioFields).max(50).default([]).refine(uniqueNames, "Scenario names must be unique"),
  budgets: z.array(BudgetFields).max(100).default([]).refine(uniqueNames, "Budget names must be unique"),
  /** Relative to the config file. */
  dataDir: z.string().min(1).default(".lagball"),
  output: z
    .strictObject({ dir: z.string().min(1), formats: z.array(z.enum(REPORT_FORMATS)) })
    .default({ dir: "lagball-reports", formats: ["html", "json"] }),
  /** Unpinned sessions older than this are deleted after a run. Null keeps everything. */
  retentionDays: z.number().int().min(1).max(3650).nullable().default(null),
});
export type Config = z.infer<typeof Config>;

export const captureOf = (config: Config): CaptureConfig =>
  CaptureConfig.parse({ ...DEFAULT_CAPTURE, headless: true, maxDurationSec: 15, ...config.capture });

export async function loadConfig(path: string): Promise<Config> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    const missing = (error as { code?: string }).code === "ENOENT";
    throw new Error(missing ? `No config at ${path}. Create one with: lagball init` : `${path} is not valid JSON`, {
      cause: error,
    });
  }
  const version = (raw as { version?: unknown } | null)?.version;
  if (typeof version === "number" && version > CONFIG_VERSION) {
    throw new Error(`${path} uses version ${version}. This Lagball reads version ${CONFIG_VERSION}.`);
  }
  const parsed = Config.safeParse(raw);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join(".") || "config"}: ${i.message}`);
    throw new Error(`${path} is not valid:\n${lines.join("\n")}`);
  }
  return parsed.data;
}

export const exampleConfig = (baseUrl: string) => ({
  version: CONFIG_VERSION,
  project: new URL(baseUrl).host,
  baseUrl,
  path: "/",
  capture: { device: "desktop", network: "none", cpuSlowdown: 1, maxDurationSec: 10 },
  runs: 3,
  scenarios: [],
  budgets: [
    {
      name: "LCP",
      metric: "LCP",
      resourceType: null,
      urlContains: null,
      kind: "absolute",
      warn: 2500,
      fail: 4000,
      missing: "incomplete",
    },
  ],
  output: { dir: "lagball-reports", formats: ["html", "json"] },
  retentionDays: null,
});
