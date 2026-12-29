// Drives the packaged desktop app against the controlled fixture.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron, type ElectronApplication, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startFixture } from "../fixtures/site.ts";
import { packagedApp, processesUsing, REMOVE } from "./platform.ts";

const data = mkdtempSync(join(tmpdir(), "lagball-desktop-"));
const shots = process.env.LAGBALL_SCREENSHOTS;
const errors: string[] = [];
let app: ElectronApplication;
let page: Page;
let fixture: Awaited<ReturnType<typeof startFixture>>;

async function launch() {
  app = await _electron.launch({
    executablePath: packagedApp,
    env: { ...process.env, LAGBALL_DATA_DIR: data } as Record<string, string>,
    chromiumSandbox: true,
  });
  page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("dialog", (d) => void d.accept());
  await page.getByRole("heading", { name: "Lagball", exact: true }).waitFor();
}

const nav = (name: string) => page.getByRole("navigation", { name: "Modules" }).getByRole("button", { name }).click();
const panel = (name: string) => page.locator(`section[aria-label="${name}"]`);
const idle = () =>
  page
    .getByRole("status")
    .filter({ hasText: /^Ready$/ })
    .waitFor({ timeout: 90_000 });
const shot = async (name: string) => shots && (await page.screenshot({ path: join(shots, `${name}.png`) }));

const MODE_TITLES = {
  lightweight: "Vitals and network",
  trace: "Main thread",
  cpu: "CPU profile",
  rendering: "Rendering",
  memory: "Memory",
  coverage: "Coverage",
};
const chooseMode = (mode: keyof typeof MODE_TITLES) =>
  panel("Recording setup").getByText(MODE_TITLES[mode], { exact: true }).click();
async function record(mode: keyof typeof MODE_TITLES) {
  await nav("Recording setup");
  await chooseMode(mode);
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await page.getByRole("button", { name: "Stop", exact: true }).waitFor();
  await idle();
}

beforeAll(async () => {
  fixture = await startFixture();
  await launch();
});
afterAll(async () => {
  await app.close();
  await fixture.close();
  rmSync(data, REMOVE);
});

test("renderer is isolated and rejects invalid commands", async () => {
  expect(
    await page.evaluate(() => [
      typeof (globalThis as { require?: unknown }).require,
      typeof (globalThis as { process?: unknown }).process,
    ]),
  ).toEqual(["undefined", "undefined"]);
  const reply = await page.evaluate(() =>
    window.lagball.request({ requestId: crypto.randomUUID(), command: "shell.exec" as never, input: {} }),
  );
  expect(reply).toMatchObject({ ok: false, error: { code: "unsupported" } });
  const health = await page.evaluate(() =>
    window.lagball.request({ requestId: crypto.randomUUID(), command: "engine.health", input: {} }),
  );
  expect(health).toMatchObject({ ok: true });
  expect(page.url()).toBe("app://lagball/index.html");
  const inlineRan = await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.__inline = true";
    document.head.append(script);
    return "__inline" in window;
  });
  expect(inlineRan).toBe(false);
  errors.length = 0; // the refusal above is logged by design
});

test("project and environment survive a restart", async () => {
  await nav("Projects");
  const projects = panel("Projects");
  await projects.getByLabel("Project name").fill("Fixture shop");
  await projects.getByRole("button", { name: "Create project" }).click();
  await projects.getByLabel("Environment name").fill("local");
  await projects.getByLabel("Base URL").fill(fixture.url);
  await projects.getByRole("button", { name: "Add environment" }).click();
  await projects.getByRole("cell", { name: fixture.url }).waitFor();
  await app.close();
  await launch();
  await nav("Projects"); // a quick close can come before the layout is saved
  await panel("Projects").getByRole("cell", { name: fixture.url }).waitFor();
});

/** What the engine has stored for the newest recording. */
const newest = () =>
  page.evaluate(async () => {
    const ask = async (command: string, input: object) => {
      const reply = await window.lagball.request({ requestId: crypto.randomUUID(), command, input } as never);
      if (!reply.ok) throw new Error(JSON.stringify(reply));
      return reply.output as never;
    };
    const [project] = (await ask("projects.list", {})) as { id: string }[];
    const [session] = (await ask("sessions.list", { projectId: project?.id })) as { id: string; state: string }[];
    const telemetry = (await ask("telemetry.get", { sessionId: session?.id })) as {
      samples: unknown[];
      marks: { kind: string }[];
      dropped: number;
    } | null;
    const requests = (await ask("network.list", { sessionId: session?.id })) as unknown[];
    return {
      state: session?.state,
      samples: telemetry?.samples.length ?? 0,
      marks: telemetry?.marks.map((m) => m.kind) ?? [],
      dropped: telemetry?.dropped,
      requests: requests.length,
    };
  });

test("record in every mode and inspect the evidence", async () => {
  await nav("Recording setup");
  const setup = panel("Recording setup");
  await setup.getByText("Browser: Google Chrome").waitFor({ timeout: 30_000 });
  await setup.getByLabel("Headless").check();
  await setup.getByLabel("Stop automatically").fill("4");

  await record("lightweight");
  // A saved recording's vitals are on the Overview, its samples and events in Live.
  await nav("Overview");
  await panel("Overview").getByText("no interaction").waitFor();
  await nav("Live");
  await panel("Live monitor").getByText("Saved recording").waitFor();
  await shot("live");

  await nav("Network");
  const network = panel("Network");
  await network.getByRole("button", { name: /image\.svg/ }).click();
  await network.getByLabel("Selected request").getByText("Response headers").waitFor();
  await panel("Inspector").getByText("reported by the browser").first().waitFor();
  await shot("network");
  await network.getByRole("button", { name: "Group by origin" }).click();
  await network.getByRole("table", { name: "Totals by origin" }).waitFor();
  const target = join(data, "export.json");
  await app.evaluate(
    ({ session }, path) => session.defaultSession.once("will-download", (_e, item) => item.setSavePath(path)),
    target,
  );
  await network.getByRole("button", { name: "Export sanitized JSON" }).click();
  await expect
    .poll(() => existsSync(target) && readFileSync(target, "utf8").includes("image.svg"), { timeout: 10_000 })
    .toBe(true);

  await nav("Findings");
  // What was measured is part of the check, so a failure tells a lost event from a missing finding.
  expect(await newest()).toMatchObject({ dropped: 0, marks: expect.arrayContaining(["longtask"]) });
  await panel("Findings")
    .getByText(/long task\(s\) blocked/)
    .waitFor();
  await shot("findings");

  await record("trace");
  await nav("Timeline");
  await panel("Timeline")
    .getByText(/long task\(s\) in view/)
    .waitFor();
  await panel("Timeline").getByRole("button", { name: "Zoom in" }).click();
  await shot("timeline");
  await panel("Timeline").getByLabel("Search the timeline").fill("Layout");
  await panel("Timeline")
    .getByText(/match\(es\), highlighted/)
    .waitFor();
  await panel("Timeline").getByLabel("Network", { exact: true }).uncheck();
  const timeline = panel("Timeline");
  const tracks = timeline.getByRole("img", { name: /Timeline of main thread/ });
  // Drag to select a time range; a plain click only selects when it lands on an event.
  await tracks.dragTo(tracks, {
    sourcePosition: { x: 100, y: 40 },
    targetPosition: { x: 300, y: 40 },
  });
  await timeline.getByLabel("Annotation text").fill("first long task");
  await timeline.getByRole("button", { name: "Add annotation" }).click();
  await timeline.getByText("first long task").waitFor();

  await record("cpu");
  await nav("CPU");
  await panel("CPU profile").getByRole("button", { name: "lagballFixtureBlockingWork" }).click();
  await shot("cpu");
  await panel("CPU profile").getByRole("button", { name: "Flame graph" }).click();
  await panel("CPU profile").getByRole("img", { name: "Aggregated flame graph of sampled stacks" }).waitFor();
  await shot("flame-graph");
  await panel("CPU profile").getByRole("button", { name: "Call tree" }).click();
  await nav("Timeline");
  await shot("timeline-cpu");
});

test("audit from the workspace", async () => {
  await nav("Audit");
  await page.locator('[data-tour="audit"]').click();
  await idle();
  await panel("Audit")
    .getByRole("button", { name: /Performance:/ })
    .waitFor({ timeout: 90_000 });
  await panel("Audit")
    .getByText(/violated rule/)
    .waitFor();
  await shot("audit");
});

test("one navigation: no tabs until asked for, split view, evidence panel and sidebar", async () => {
  await nav("Network");
  expect(await page.locator(".dv-tabs-and-actions-container").first().isVisible()).toBe(false);
  await page.getByLabel("Open beside").selectOption("findings");
  await panel("Findings").waitFor();
  expect(await panel("Network").isVisible()).toBe(true);
  await page.getByRole("button", { name: "Close the split view" }).click();
  await page.getByLabel("Open beside").waitFor();

  const inspector = panel("Inspector");
  const open = await inspector.isVisible();
  await page.keyboard.press("Control+i");
  await expect.poll(() => inspector.isVisible()).toBe(!open);

  await page.keyboard.press("Control+b");
  const sidebar = page.getByRole("navigation", { name: "Modules" });
  await expect.poll(async () => (await sidebar.boundingBox())?.width, { timeout: 10_000 }).toBeLessThan(60);
  await nav("Network"); // the names stay when only the icons show
  await page.keyboard.press("ArrowDown");
  expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Timeline");
  await page.keyboard.press("Control+b");
});

test("palette, theme, shortcuts and layout persistence", async () => {
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search commands").fill("toggle light");
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("light");
  await shot("light");
  await nav("Sessions");
  await page.waitForTimeout(800); // layout save is debounced
  await app.close();
  await launch();
  await panel("Sessions").waitFor();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("light");
  await page.setViewportSize({ width: 1024, height: 640 });
  await shot("small");
  // The dock relayouts asynchronously after a resize.
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBe(0);
  expect(errors).toEqual([]);
});

test("a crashed engine is restarted and closing leaves no processes", async () => {
  await nav("Recording setup");
  await panel("Recording setup").getByLabel("Headless").check();
  await panel("Recording setup").getByLabel("Stop automatically").fill("60");
  // Compare process ids, so browsers belonging to other programs cannot affect the result.
  const before = new Set(processesUsing("--remote-debugging-pipe"));
  const started = () => processesUsing("--remote-debugging-pipe").filter((pid) => !before.has(pid));
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await page.getByRole("button", { name: "Stop", exact: true }).waitFor();
  await expect.poll(() => started().length).toBeGreaterThan(0);
  const health = () =>
    page.evaluate(() =>
      window.lagball.request({ requestId: crypto.randomUUID(), command: "engine.health", input: {} }),
    );
  // Wait for a periodic save that holds measurements. How soon that is depends on the computer.
  await expect.poll(async () => (await newest()).samples, { timeout: 40_000 }).toBeGreaterThan(0);
  const first = await health();
  const pid = first.ok ? (first.output as { pid: number }).pid : 0;
  process.kill(pid, "SIGKILL");
  await expect
    .poll(
      async () => {
        const reply = await health();
        return reply.ok && (reply.output as { pid: number }).pid !== pid;
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  await idle(); // the interrupted recording is shown as finished
  // What was captured before the crash survives it.
  const saved = await newest();
  expect(saved.state).toBe("failed");
  expect(saved.samples).toBeGreaterThan(0);
  expect(saved.requests).toBeGreaterThan(0);
  await expect.poll(() => started(), { timeout: 10_000 }).toEqual([]);
  await app.close();
  await expect.poll(() => processesUsing(data).length, { timeout: 10_000 }).toBe(0);
  await launch();
});

test("the data folder can be changed only to an empty or Lagball folder", async () => {
  const change = async (folder: string) => {
    await app.evaluate(({ app: electron, dialog }, path) => {
      electron.relaunch = () => {}; // the test relaunches itself so the new process stays controlled
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
    }, folder);
    return page.evaluate(() =>
      window.lagball.changeDataFolder().then(
        () => "ok",
        (e: Error) => e.message,
      ),
    );
  };
  expect(await change(data)).toContain("empty folder");
  const fresh = mkdtempSync(join(tmpdir(), "lagball-moved-"));
  const closed = app.waitForEvent("close");
  await change(fresh).catch(() => {}); // the app quits while the call is in flight
  await closed;
  await launch();
  await nav("Projects");
  await panel("Projects").getByText("Create a project").waitFor();
  expect(existsSync(join(fresh, "pulse.sqlite"))).toBe(true);
  rmSync(join(data, "location.json"));
  await app.close();
  await launch();
  await nav("Projects"); // the restored layout may show another tab
  await panel("Projects").getByRole("cell", { name: fixture.url }).waitFor();
  rmSync(fresh, REMOVE);
});
