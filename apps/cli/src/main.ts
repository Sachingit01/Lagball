import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type BudgetResult, HttpUrl, LagballError, type Metric } from "@lagball/contracts";
import { type Client, connect, type Finished } from "./client.ts";
import { type Config, exampleConfig, loadConfig, REPORT_FORMATS } from "./config.ts";

const HELP = `Lagball: local web performance measurements

Usage: lagball <command> [options]

Commands
  init --url <url>            Write an example lagball.config.json
  record                      Record the configured path once
  audit                       Run Lighthouse and axe once
  run                         Run every scenario, check budgets, write reports
  compare <base> <candidate>  Compare two selections of recorded sessions
  budget check <sessions>     Check the budgets for recorded sessions
  report export <sessions>    Write a report for recorded sessions

A selection is a release name, "pinned", or session ids separated by commas.

Options
  --config <file>       Config file (default lagball.config.json)
  --url <url>           Override baseUrl
  --path <path>         Override path
  --runs <n>            Override runs
  --release <name>      Label the new sessions, such as a Git hash
  --baseline <sel>      Baseline selection, for relative budgets and reports
  --form-factor <f>     desktop or mobile, for audit (default desktop)
  --format <f>          ${REPORT_FORMATS.join(", ")} (default html)
  --out <file>          File name for report export
  --json                Print one JSON document to stdout
  --help                Show this text

Secrets that scenarios refer to are read from LAGBALL_SECRET_<NAME>.

Exit codes
  0  Success, and all budgets passed
  1  Could not run: configuration, browser, unreachable page or interruption
  2  A budget failed
  3  A measurement is incomplete, so budgets could not be decided
  If several apply, 1 wins over 2, and 2 wins over 3.
`;

const EXIT = { ok: 0, failure: 1, budget: 2, incomplete: 3 } as const;
type ExitCode = (typeof EXIT)[keyof typeof EXIT];

interface Outcome {
  readonly code: ExitCode;
  readonly json: object;
  readonly text: string;
}

const progress = (line: string) => process.stderr.write(`${line}\n`);

const { values: flags, positionals } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        config: { type: "string", default: "lagball.config.json" },
        url: { type: "string" },
        path: { type: "string" },
        runs: { type: "string" },
        release: { type: "string", default: "" },
        baseline: { type: "string" },
        "form-factor": { type: "string", default: "desktop" },
        format: { type: "string", default: "html" },
        out: { type: "string" },
        json: { type: "boolean", default: false },
        help: { type: "boolean", default: false },
      },
    });
  } catch (error) {
    progress(`${(error as Error).message}\nTry: lagball --help`);
    process.exit(EXIT.failure);
  }
})();

const line = (m: Metric) =>
  `  ${m.name}: ${Math.round(m.value * 1000) / 1000} ${m.unit}${m.basis === "modelled" ? " (modelled)" : ""}`;

/** A recording that never reached the page is a failed execution. One that was cut short is incomplete. */
function codeOf(runs: readonly Finished[], budgets: readonly BudgetResult[]): ExitCode {
  if (runs.some((r) => r.session.state === "cancelled" || (r.session.state === "failed" && !reached(r)))) {
    return EXIT.failure;
  }
  if (budgets.some((b) => b.outcome === "fail")) return EXIT.budget;
  const incomplete = budgets.some((b) => b.outcome === "incomplete") || runs.some((r) => r.session.state === "failed");
  return incomplete ? EXIT.incomplete : EXIT.ok;
}
const reached = ({ session, manifest }: Finished) =>
  session.kind === "recording" && manifest !== null && manifest.stopReason !== "error";

async function metricsOf(client: Client, ids: readonly string[]): Promise<Record<string, Metric[]>> {
  const all = await client.call("metrics.list", { projectId: client.projectId });
  return Object.fromEntries(
    ids.map((id) => [id, all.filter((m) => m.sessionId === id).map(({ sessionId: _, ...metric }) => metric)]),
  );
}

async function single(client: Client, run: Finished): Promise<Outcome> {
  const { id, state } = run.session;
  const metrics = (await metricsOf(client, [id]))[id] ?? [];
  return {
    code: codeOf([run], []),
    json: { session: run.session, partial: run.manifest?.partial ?? [], metrics },
    text: [`Session ${id}: ${state}`, ...metrics.map(line)].join("\n"),
  };
}

const budgetText = (results: readonly BudgetResult[]) =>
  results
    .map((r) => `  ${r.outcome.toUpperCase()} ${r.budget.name}: ${r.actual ?? "n/a"} ${r.unit}. ${r.detail}`)
    .join("\n");

type Format = (typeof REPORT_FORMATS)[number];
async function report(
  client: Client,
  format: Format,
  sessionIds: string[],
  baselineIds: string[],
  path?: string,
  dir = ".",
) {
  const file = await client.call("exports.create", { sessionIds, baselineIds, format, raw: [] });
  const target = resolve(path ?? join(dir, file.fileName));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, Buffer.from(file.base64, "base64"));
  progress(`Wrote ${target}`);
  return target;
}

async function run(client: Client, config: Config, configDir: string): Promise<Outcome> {
  const baselineIds = flags.baseline ? await client.select(flags.baseline) : [];
  const targets = config.scenarios.length ? config.scenarios : [null];
  const scenarios: object[] = [];
  const codes: ExitCode[] = [];
  const text: string[] = [];
  for (const definition of targets) {
    const name = definition?.name ?? config.path;
    const scenarioId = definition ? await client.scenario(definition) : undefined;
    const runs: Finished[] = [];
    for (let i = 1; i <= config.runs && !stopping; i++) {
      runs.push(await client.record(config.path, `${name} ${i}/${config.runs}`, flags.release, scenarioId));
    }
    const ids = runs.map((r) => r.session.id);
    const budgets = await client.budgets(ids, baselineIds);
    const files: string[] = [];
    const dir = resolve(configDir, config.output.dir);
    for (const format of config.output.formats)
      files.push(await report(client, format, ids, baselineIds, undefined, dir));
    const code = codeOf(runs, budgets);
    codes.push(code);
    scenarios.push({ name, code, sessions: ids, metrics: await metricsOf(client, ids), budgets, files });
    text.push(`${name}: ${runs.length} run(s)`, budgetText(budgets));
  }
  if (config.retentionDays !== null) {
    const input = { projectId: client.projectId, olderThanDays: config.retentionDays, dryRun: false };
    const { sessions } = await client.call("storage.prune", input);
    if (sessions) progress(`Deleted ${sessions} session(s) older than ${config.retentionDays} days`);
  }
  const code = ([EXIT.failure, EXIT.budget, EXIT.incomplete] as const).find((c) => codes.includes(c)) ?? EXIT.ok;
  return { code, json: { scenarios }, text: text.filter(Boolean).join("\n") };
}

async function compare(client: Client, base: string, candidate: string): Promise<Outcome> {
  const comparison = await client.call("comparisons.create", {
    baselineIds: await client.select(base),
    candidateIds: await client.select(candidate),
  });
  const number = (v: number | null | undefined) =>
    v === null || v === undefined ? "n/a" : Math.round(v * 1000) / 1000;
  const text = [
    ...comparison.warnings.map((w) => `Note: ${w}`),
    ...comparison.mismatches.map((m) => `Different ${m.key}: ${m.baseline} / ${m.candidate}`),
    ...comparison.metrics.map(
      (m) =>
        `  ${m.name}: ${number(m.baseline?.median)} to ${number(m.candidate?.median)} ${m.unit}, ${m.verdict} (${m.reason})`,
    ),
  ].join("\n");
  return { code: comparison.comparable ? EXIT.ok : EXIT.incomplete, json: comparison, text };
}

async function init(): Promise<Outcome> {
  const url = HttpUrl.safeParse(flags.url);
  if (!url.success) throw new Error("Give the site to measure: lagball init --url https://example.com/");
  const path = resolve(flags.config);
  // "wx" never overwrites a config that exists.
  await writeFile(path, `${JSON.stringify(exampleConfig(url.data), null, 2)}\n`, { flag: "wx" }).catch((error) => {
    throw error.code === "EEXIST" ? new Error(`${path} already exists`) : error;
  });
  return { code: EXIT.ok, json: { config: path }, text: `Wrote ${path}` };
}

let stopping = false;

async function main(): Promise<Outcome> {
  const command = positionals.slice(0, ["budget", "report"].includes(positionals[0] ?? "") ? 2 : 1).join(" ");
  const [first, second] = positionals.slice(command.split(" ").length);
  const need = (value: string | undefined, what: string): string => {
    if (!value) throw new Error(`${command} needs ${what}. Try: lagball --help`);
    return value;
  };
  if (command === "init") return init();
  const commands: Record<string, (client: Client, config: Config, dir: string) => Promise<Outcome>> = {
    record: async (client, config) => single(client, await client.record(config.path, "", flags.release)),
    audit: async (client, config) => {
      const factor = flags["form-factor"];
      if (factor !== "desktop" && factor !== "mobile") throw new Error("--form-factor is desktop or mobile");
      return single(client, await client.audit(config.path, factor));
    },
    run,
    compare: (client) => compare(client, need(first, "a baseline"), need(second, "a candidate")),
    "budget check": async (client, config) => {
      if (!config.budgets.length) throw new Error("The config has no budgets");
      const ids = await client.select(need(first, "sessions"));
      const budgets = await client.budgets(ids, flags.baseline ? await client.select(flags.baseline) : []);
      return { code: codeOf([], budgets), json: { budgets }, text: budgetText(budgets) };
    },
    "report export": async (client) => {
      const format = REPORT_FORMATS.find((f) => f === flags.format);
      if (!format) throw new Error(`--format is one of ${REPORT_FORMATS.join(", ")}`);
      const ids = await client.select(need(first, "sessions"));
      const file = await report(
        client,
        format,
        ids,
        flags.baseline ? await client.select(flags.baseline) : [],
        flags.out,
      );
      return { code: EXIT.ok, json: { file }, text: file };
    },
  };
  const action = Object.hasOwn(commands, command) ? commands[command] : undefined;
  if (!action) throw new Error(`Unknown command "${command}". Try: lagball --help`);

  const configPath = resolve(flags.config);
  const loaded = await loadConfig(configPath);
  const runs = flags.runs === undefined ? loaded.runs : Number(flags.runs);
  if (!Number.isInteger(runs) || runs < 1 || runs > 20) throw new Error("--runs is a whole number from 1 to 20");
  const config: Config = {
    ...loaded,
    runs,
    baseUrl: flags.url === undefined ? loaded.baseUrl : HttpUrl.parse(flags.url),
    path: flags.path ?? loaded.path,
  };
  const client = await connect(config, dirname(configPath), progress);
  let closing: Promise<void> | undefined;
  const close = () => (closing ??= client.close());
  const interrupt = () => {
    if (stopping) return;
    stopping = true;
    progress("Stopping. The browser is being closed.");
    void close();
  };
  process.on("SIGINT", interrupt).on("SIGTERM", interrupt).on("SIGHUP", interrupt);
  try {
    for (const [key, value] of Object.entries(process.env)) {
      const name = key.startsWith("LAGBALL_SECRET_") ? key.slice("LAGBALL_SECRET_".length) : "";
      if (name && value) await client.call("secrets.set", { name, value });
    }
    return await action(client, config, dirname(configPath));
  } finally {
    await close();
  }
}

if (flags.help || !positionals.length) {
  process.stdout.write(HELP);
  process.exitCode = flags.help ? EXIT.ok : EXIT.failure;
} else {
  try {
    const { code, json, text } = await main();
    process.stdout.write(flags.json ? `${JSON.stringify({ exitCode: code, ...json }, null, 2)}\n` : `${text}\n`);
    process.exitCode = stopping ? EXIT.failure : code;
  } catch (error) {
    const { message } = error as Error;
    const code = error instanceof LagballError ? error.code : "error";
    if (flags.json) process.stdout.write(`${JSON.stringify({ exitCode: EXIT.failure, error: { code, message } })}\n`);
    progress(stopping ? "Stopped before the measurement was complete." : `Error: ${message}`);
    process.exitCode = EXIT.failure;
  }
}
