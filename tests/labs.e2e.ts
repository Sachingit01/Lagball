// The labs in the packaged desktop app: journeys, experiments, comparison, budgets, reports, memory, coverage.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron, type ElectronApplication, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startLab } from "../fixtures/lab.ts";
import { packagedApp, REMOVE } from "./platform.ts";

const data = mkdtempSync(join(tmpdir(), "pulse-labs-"));
const shots = process.env.PULSE_SCREENSHOTS;
const errors: string[] = [];
let app: ElectronApplication;
let page: Page;
let lab: Awaited<ReturnType<typeof startLab>>;

const nav = (name: string) =>
  page.getByRole("navigation", { name: "Modules" }).getByRole("button", { name, exact: true }).click();
const panel = (name: string) => page.locator(`section[aria-label="${name}"]`);
const idle = () =>
  page
    .getByRole("status")
    .filter({ hasText: /^Ready$/ })
    .waitFor({ timeout: 90_000 });
const shot = async (name: string) => shots && (await page.screenshot({ path: join(shots, `${name}.png`) }));

async function record(path: string, mode: string, seconds = "4") {
  await nav("Recording setup");
  const setup = panel("Recording setup");
  await setup.getByLabel("Path").fill(path);
  await setup.getByLabel("Capture mode").selectOption(mode);
  await setup.getByLabel("Stop automatically").fill(seconds);
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await page.getByRole("button", { name: "Stop", exact: true }).waitFor();
}

beforeAll(async () => {
  lab = await startLab();
  app = await _electron.launch({
    executablePath: packagedApp,
    env: { ...process.env, PULSE_DATA_DIR: data } as Record<string, string>,
    chromiumSandbox: true,
  });
  page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("dialog", (d) => void d.accept());
  const projects = panel("Projects");
  await projects.getByLabel("Project name").fill("TEST FIXTURE lab");
  await projects.getByRole("button", { name: "Create project" }).click();
  await projects.getByLabel("Environment name").fill("local");
  await projects.getByLabel("Base URL").fill(lab.url);
  await projects.getByRole("button", { name: "Add environment" }).click();
  await projects.getByRole("cell", { name: lab.url }).waitFor();
  await nav("Recording setup");
  await panel("Recording setup").getByLabel("Headless").check();
});
afterAll(async () => {
  await app.close();
  await lab.close();
  rmSync(data, REMOVE);
});

test("rendering lab: slow frames, and a shift with images before and after", async () => {
  await nav("Recording setup");
  await panel("Recording setup").getByLabel("Take screenshots").check();
  await record("/jank", "rendering");
  await idle();
  await nav("Recording setup");
  await panel("Recording setup").getByLabel("Take screenshots").uncheck();
  await nav("Rendering");
  const rendering = panel("Rendering");
  await rendering.getByRole("table", { name: "Slow frames" }).waitFor();
  await rendering.getByRole("img", { name: "Element positions after the shift" }).waitFor();
  await rendering.getByRole("img", { name: "Element positions after the shift" }).scrollIntoViewIfNeeded();
  await shot("rendering");
});

test("memory lab: snapshots by hand, growth and the retaining path", async () => {
  await record("/leak", "memory", "60");
  await nav("Memory");
  const memory = panel("Memory");
  const take = memory.getByRole("button", { name: "Take heap snapshot" });
  const taken = () => page.locator("footer").filter({ hasText: /Saved heap-/ });
  await expect.poll(() => take.isEnabled(), { timeout: 20_000 }).toBe(true);
  await take.click();
  await taken().waitFor({ timeout: 30_000 });
  await expect.poll(() => take.isEnabled(), { timeout: 30_000 }).toBe(true);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await idle();
  await memory.getByRole("table", { name: "Constructors" }).waitFor({ timeout: 60_000 });
  await memory.getByLabel("Filter constructors").fill("Window");
  await memory.getByRole("table", { name: "Constructors" }).getByRole("button").first().click();
  await memory.locator("table[aria-label$=' objects']").getByRole("button").first().click();
  await memory.getByText(/What keeps @\d+ alive/).waitFor();
  await shot("memory");
});

test("coverage and resources: source view and bundle treemap", async () => {
  await nav("Recording setup");
  await panel("Recording setup").getByLabel("Capture mode").selectOption("coverage");
  await panel("Recording setup").getByLabel("Keep source text").check();
  await record("/coverage", "coverage", "3");
  await idle();
  await nav("Coverage");
  const coverage = panel("Coverage");
  await coverage.getByRole("button", { name: /coverage\.js/ }).click();
  await coverage.locator("del").filter({ hasText: "never called" }).waitFor();
  await shot("coverage");

  await nav("Resources");
  const resources = panel("Resources");
  await resources.getByRole("table", { name: "Largest subtrees" }).waitFor();
  const stats = join(data, "stats.json");
  const inputs = { "src/app.js": { bytesInOutput: 300 }, "node_modules/lib/i.js": { bytesInOutput: 700 } };
  writeFileSync(stats, JSON.stringify({ outputs: { "coverage.js": { bytes: 1000, inputs } } }));
  await resources.getByLabel("Build statistics").setInputFiles(stats);
  await resources.getByRole("img", { name: "Modules of coverage.js by size" }).scrollIntoViewIfNeeded();
  await resources.getByRole("cell", { name: "lib", exact: true }).waitFor();
  await shot("resources");
});

test("journey editor, experiment, comparison, budgets and report", async () => {
  await nav("Journeys");
  const journeys = panel("Journeys");
  await journeys.getByRole("button", { name: "New journey" }).click();
  await journeys.getByLabel("Journey name").fill("Load report");
  const step = (n: number) => journeys.getByRole("listitem", { name: `Step ${n}`, exact: true });
  await step(1).getByLabel("Path", { exact: true }).fill("/dashboard");
  await journeys.getByRole("button", { name: "Add step" }).click();
  expect(await journeys.getByRole("button", { name: "Save journey" }).isDisabled()).toBe(true);
  await step(2).getByLabel("Locators").fill("role=button :: Load report");
  await journeys.getByLabel("Action to add").selectOption("assert-text");
  await journeys.getByRole("button", { name: "Add step" }).click();
  await step(3).getByLabel("Locators").fill("testid=report");
  await step(3).getByLabel("Expected text").fill("Report ready");
  // An unsaved draft survives switching panels.
  await nav("Sessions");
  await nav("Journeys");
  await shot("journey-editor");
  await journeys.getByRole("button", { name: "Save journey" }).click();
  await journeys.getByRole("button", { name: "Use for recording" }).click();

  await nav("Recording setup");
  await panel("Recording setup").getByLabel("Capture mode").selectOption("lightweight");
  await panel("Recording setup").getByLabel("Stop automatically").fill("30");
  await nav("Experiments");
  const experiments = panel("Experiments");
  await experiments.getByLabel("Name of the runs").fill("Without vendor script");
  await experiments.getByLabel("Runs per side").fill("3");
  await experiments.getByLabel("Setting to change").selectOption("blockUrls");
  await experiments.getByLabel("Candidate: URL pattern").fill(lab.vendorPattern);
  await experiments.getByRole("button", { name: "Start 6 recording(s)" }).click();
  await experiments.getByRole("cell", { name: "6 completed" }).waitFor({ timeout: 90_000 });
  await idle();
  await shot("experiment");
  await experiments.getByRole("button", { name: "Compare both sides" }).click();
  const compare = panel("Compare");
  await compare.getByText('only "blockUrls" was changed').waitFor({ timeout: 30_000 });
  await compare
    .getByRole("row", { name: /^Long task time beyond 50 ms/ })
    .getByText("improved")
    .waitFor();
  await compare.getByLabel("Sessions to compare").first().waitFor();
  await compare.locator("summary").click();
  await shot("compare");

  await nav("Budgets");
  const budgets = panel("Budgets");
  await budgets.getByRole("button", { name: "Up to 80 requests" }).click();
  await budgets.getByRole("table", { name: "Budget outcomes" }).getByText("pass").waitFor();
  await budgets.locator("summary").click();
  await shot("budgets");

  await nav("Reports");
  const reports = panel("Reports");
  await reports.getByRole("button", { name: "Prepare file" }).click();
  const target = join(data, "report.html");
  await app.evaluate(
    ({ session }, path) => session.defaultSession.once("will-download", (_e, item) => item.setSavePath(path)),
    target,
  );
  await reports.getByRole("button", { name: "Save file" }).click({ timeout: 30_000 });
  await expect
    .poll(() => existsSync(target) && readFileSync(target, "utf8").includes("</html>"), { timeout: 10_000 })
    .toBe(true);
  await reports.locator("summary").click();
  await shot("reports");

  await nav("Journeys");
  await page.getByLabel("Session", { exact: true }).selectOption({ index: 0 });
  await journeys.getByRole("table", { name: "Journey steps" }).getByText("passed").first().waitFor();
});

test("history, settings and storage", async () => {
  await nav("Sessions");
  const sessions = panel("Sessions");
  await sessions.getByRole("button", { name: "Pin as baseline" }).first().click();
  await sessions.getByRole("button", { name: "Pinned", exact: true }).waitFor();
  await sessions.getByLabel("Release or Git hash").fill("abc123");
  await sessions.getByRole("button", { name: "Save labels" }).click();
  await sessions.getByRole("cell", { name: "abc123" }).waitFor();
  await nav("Settings and storage");
  const settings = panel("Settings and storage");
  await settings.getByLabel("Own domains").fill("example.com");
  await settings.getByRole("button", { name: "Save settings" }).click();
  await settings.getByRole("button", { name: "Back up the database" }).click();
  await page.locator("footer").filter({ hasText: "Database copied to" }).waitFor();
  await shot("settings");
  await settings.getByLabel(/older than/).fill("0");
  await settings.getByRole("button", { name: "Delete old sessions" }).click();
  await nav("Sessions");
  await expect.poll(() => sessions.getByRole("table", { name: "Sessions" }).getByRole("row").count()).toBe(2);
  expect(errors).toEqual([]);
});

test("every panel has names for its controls, at small size and at 200% zoom", async () => {
  const axe = readFileSync(join(import.meta.dirname, "../node_modules/axe-core/axe.min.js"), "utf8");
  const names = await page.getByRole("navigation", { name: "Modules" }).getByRole("button").allInnerTexts();
  expect(names.length).toBe(19);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.webContents.setZoomFactor(2));
  await page.waitForTimeout(300);
  await shot("zoom-200");
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.webContents.setZoomFactor(1));
  // Chromium lets the keyboard focus a scroller without focusable content. axe does not know that, so it is checked here.
  await page.getByRole("button", { name: "Log", exact: true }).click();
  const focused = await page.evaluate(() => {
    const box = document.createElement("div");
    box.style.cssText = "height:20px;overflow:auto";
    box.innerHTML = "<p style='height:200px'>text</p>";
    document.querySelector("footer")?.after(box);
    box.focus();
    const result = document.activeElement === box;
    box.remove();
    return result;
  });
  expect(focused).toBe(true);
  // evaluate() belongs to the test harness; the page's own CSP still forbids injected scripts.
  const problems: string[] = [];
  for (const theme of ["dark", "light"]) {
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t;
    }, theme);
    // The inspector and the log stay open beside the views, so they are checked with each.
    for (const name of names) {
      await nav(name);
      const found = (await page.evaluate(
        `${axe}; axe.run(document, {
            runOnly: ["wcag2a", "wcag2aa"],
            resultTypes: ["violations"],
            rules: { "scrollable-region-focusable": { enabled: false } },
          })
          .then((r) => r.violations.map((v) => v.id + ": " + v.nodes[0].target.join(" ") + " x" + v.nodes.length))`,
      )) as string[];
      problems.push(...found.map((f) => `${theme} ${name}: ${f}`));
    }
  }
  expect([...new Set(problems)]).toEqual([]);
});
