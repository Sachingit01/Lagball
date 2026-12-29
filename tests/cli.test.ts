// The built CLI as a separate process: exit codes, output channels, secrets and clean interruption.
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { afterAll, beforeAll, expect, test } from "vitest";
import { FIXTURE_PASSWORD, startLab } from "../fixtures/lab.ts";
import { descendants, isRunning, REMOVE } from "./platform.ts";

const cli = join(import.meta.dirname, "../apps/cli");
const dir = mkdtempSync(join(tmpdir(), "lagball-cli-"));
let lab: Awaited<ReturnType<typeof startLab>>;
beforeAll(async () => {
  await build({ root: cli, configFile: join(cli, "vite.config.mjs"), logLevel: "error" });
  lab = await startLab();
});
afterAll(async () => {
  await lab.close();
  rmSync(dir, REMOVE);
});

function start(args: string[], env: Record<string, string> = {}) {
  const child = spawn(process.execPath, [join(cli, "dist/lagball.mjs"), ...args], {
    cwd: dir,
    env: { ...process.env, ...env },
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d) => (stdout += d));
  child.stderr.on("data", (d) => (stderr += d));
  const done = new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) =>
    child.on("close", (code) => resolve({ code, stdout, stderr })),
  );
  return { child, done, stderr: () => stderr };
}
const lagball = (args: string[], env?: Record<string, string>) => start(args, env).done;

const budget = (name: string, metric: string, warn: number, fail: number) => ({
  name,
  metric,
  resourceType: null,
  urlContains: null,
  kind: "absolute",
  warn,
  fail,
  missing: "incomplete",
});
function config(name: string, change: Record<string, unknown> = {}): string {
  const base = {
    version: 1,
    project: name,
    baseUrl: lab.url,
    path: "/shop?v=improved",
    capture: { maxDurationSec: 3 },
    runs: 1,
    dataDir: `data-${name}`,
    output: { dir: `out-${name}`, formats: [] },
  };
  writeFileSync(join(dir, `${name}.json`), JSON.stringify({ ...base, ...change }));
  return `${name}.json`;
}

test("usage and configuration errors exit with 1 and explain themselves", async () => {
  expect((await lagball(["--help"])).code).toBe(0);
  expect(await lagball([])).toMatchObject({ code: 1 });
  expect((await lagball(["dance"])).stderr).toContain('Unknown command "dance"');
  expect((await lagball(["run", "--nope"])).code).toBe(1);
  expect(await lagball(["run"])).toMatchObject({ code: 1, stderr: expect.stringContaining("lagball init") });
  const invalid = await lagball(["run", "--config", config("invalid", { runs: 0, extra: 1 }), "--json"]);
  expect(invalid.stderr).toContain("runs:");
  expect(JSON.parse(invalid.stdout)).toMatchObject({ exitCode: 1 });
  expect((await lagball(["run", "--config", config("newer", { version: 2 })])).stderr).toContain("reads version 1");

  expect(await lagball(["init", "--url", "https://example.com/"])).toMatchObject({ code: 0 });
  expect((await lagball(["init", "--url", "https://example.com/"])).stderr).toContain("already exists");
});

test("run: pass, budget violation, incomplete and unreachable have their own exit codes", async () => {
  const script = (fail: number) => ({ budgets: [budget("script", "script-bytes", fail, fail)] });
  const report = { output: { dir: "out", formats: ["html", "json"] } };
  // Separate data folders, so these can run side by side.
  const [pass, fail, incomplete, dead] = await Promise.all([
    lagball(["run", "--json", "--release", "v1", "--config", config("pass", { ...script(1e6), ...report })]),
    lagball(["run", "--json", "--config", config("fail", script(10))]),
    lagball(["run", "--json", "--config", config("incomplete", { budgets: [budget("inp", "INP", 200, 500)] })]),
    lagball(["run", "--json", "--config", config("dead", { baseUrl: "http://127.0.0.1:1/", ...script(1e6) })]),
  ]);
  expect([pass, fail, incomplete, dead].map((r) => r.code)).toEqual([0, 2, 3, 1]);
  const [scenario] = JSON.parse(pass.stdout).scenarios;
  expect(scenario.budgets[0].outcome).toBe("pass");
  expect(Object.values(scenario.metrics).flat()).toContainEqual(expect.objectContaining({ name: "LCP" }));
  expect(
    readdirSync(join(dir, "out"))
      .map((f) => f.split(".").at(-1))
      .sort(),
  ).toEqual(["html", "json"]);

  // Later commands work on the stored sessions, by release name.
  const again = await lagball(["budget", "check", "v1", "--config", "pass.json"]);
  expect(again).toMatchObject({ code: 0, stdout: expect.stringContaining("PASS script") });
  const exported = await lagball([
    "report",
    "export",
    "v1",
    "--format",
    "csv",
    "--out",
    "v1.csv",
    "--config",
    "pass.json",
  ]);
  expect(exported.code).toBe(0);
  expect(readFileSync(join(dir, "v1.csv"), "utf8")).toContain("script-bytes");
  expect((await lagball(["compare", "v1", "v2", "--config", "pass.json"])).stderr).toContain(
    'No finished session matches "v2"',
  );
});

test("a scenario takes its secret from the environment", async () => {
  const step = (action: string, rest = {}) => ({ id: crypto.randomUUID(), action, timeoutMs: 3000, ...rest });
  const steps = [
    step("navigate", { path: "/login" }),
    step("fill", { locators: [{ by: "css", value: "input[type=password]" }], secret: "LOGIN" }),
    step("click", { locators: [{ by: "role", value: "button", name: "Sign in" }] }),
    step("assert-url", { contains: "/dashboard" }),
  ];
  const file = config("login", { scenarios: [{ formatVersion: 1, name: "login", steps }], capture: {} });
  const right = await lagball(["run", "--config", file], { LAGBALL_SECRET_LOGIN: FIXTURE_PASSWORD });
  expect(right.code).toBe(0);
  const wrong = await lagball(["run", "--config", file], { LAGBALL_SECRET_LOGIN: "not the password" });
  expect(wrong).toMatchObject({ code: 3, stderr: expect.stringContaining("Step 4 (assert-url) failed") });
  const none = await lagball(["run", "--config", file]);
  expect(none).toMatchObject({ code: 1, stderr: expect.stringContaining("Set these secrets first: LOGIN") });
  expect(right.stdout + right.stderr + wrong.stderr).not.toContain("password");
});

// Windows has no signal that another program can send: kill() ends the process at once there.
test.skipIf(process.platform === "win32")(
  "Ctrl+C closes the browser, keeps the data readable and exits with 1",
  async () => {
    const file = config("interrupt", { capture: { maxDurationSec: 60 }, runs: 5 });
    const { child, done } = start(["run", "--config", file]);
    await new Promise((resolve) => setTimeout(resolve, 5000));
    const browser = descendants("--remote-debugging-pipe", child.pid);
    expect(browser.length).toBeGreaterThan(0);
    child.kill("SIGINT");
    const { code, stderr } = await done;
    expect(code).toBe(1);
    expect(stderr).toContain("Stopping");
    expect(browser.filter(isRunning)).toEqual([]);
    // The data folder is usable again at once.
    const next = await lagball(["record", "--config", config("interrupt", { capture: { maxDurationSec: 3 } })]);
    expect(next.code).toBe(0);
  },
);
