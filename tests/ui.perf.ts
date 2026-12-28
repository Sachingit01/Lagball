// The packaged workspace with 10k requests and a 500k-event trace (generated stress data).
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron } from "playwright";
import { expect, test } from "vitest";
import { stressRequests, stressTrace } from "../fixtures/stress.ts";
import { DEFAULT_CAPTURE } from "../packages/contracts/src/index.ts";
import {
  artifactStore,
  environmentRepository,
  networkRepository,
  openDatabase,
  projectRepository,
  sessionRepository,
} from "../packages/storage/src/index.ts";

async function seed(dir: string): Promise<void> {
  const db = openDatabase(join(dir, "pulse.sqlite"));
  const project = projectRepository(db).create({ name: "STRESS DATA", description: "generated" });
  const environment = environmentRepository(db).create({
    projectId: project.id,
    name: "none",
    baseUrl: "https://stress.invalid/",
  });
  const sessions = sessionRepository(db);
  const session = sessions.create({
    projectId: project.id,
    environmentId: environment.id,
    label: "stress",
    kind: "recording",
  });
  sessions.setState(session.id, "completed");
  networkRepository(db).replace(session.id, stressRequests(10_000));
  const artifacts = artifactStore(db, join(dir, "artifacts"));
  await artifacts.write(session.id, "trace.json", stressTrace(500_000));
  const manifest = {
    url: "https://stress.invalid/",
    config: DEFAULT_CAPTURE,
    browser: { product: "none", version: "0" },
    host: { os: "", cpu: "", cores: 0, memoryGiB: 0 },
    targets: [],
    partial: ["generated stress data"],
    stopReason: "user",
    durationMs: 50_000,
    startSeconds: 0,
  };
  await artifacts.write(session.id, "manifest.json", JSON.stringify(manifest));
  db.sqlite.close();
}

test("10k requests and a large trace stay usable", async () => {
  const data = mkdtempSync(join(tmpdir(), "pulse-stress-"));
  mkdirSync(join(data, "data"));
  await seed(join(data, "data"));
  const launched = performance.now();
  const app = await _electron.launch({
    executablePath: join(import.meta.dirname, "../apps/desktop/out/PULSE-linux-x64/pulse"),
    env: { ...process.env, PULSE_DATA_DIR: data } as Record<string, string>,
    chromiumSandbox: true,
  });
  try {
    const page = await app.firstWindow();
    await page.locator(`section[aria-label="Projects"]`).waitFor();
    const startupMs = Math.round(performance.now() - launched);
    const nav = (name: string) =>
      page.getByRole("navigation", { name: "Modules" }).getByRole("button", { name }).click();
    const timed = async (action: () => Promise<unknown>) => {
      const start = performance.now();
      await action();
      return Math.round(performance.now() - start);
    };
    const network = page.locator('section[aria-label="Network"]');
    const openMs = await timed(async () => {
      await nav("Network");
      await network.getByText("10000 of 10000").waitFor({ timeout: 60_000 });
    });
    const searchMs = await timed(async () => {
      await network.getByLabel("Search requests").fill("asset/9999.js");
      await network.getByText("1 of 10000").waitFor();
    });
    await network.getByLabel("Search requests").fill("");
    const domRows = await network.getByRole("row").count();

    const timeline = page.locator('section[aria-label="Timeline"]');
    const traceOpenMs = await timed(async () => {
      await nav("Timeline");
      await timeline.getByText(/long task\(s\) in view/).waitFor({ timeout: 120_000 });
    });
    const zoomMs = await timed(async () => {
      for (let i = 0; i < 5; i++) await timeline.getByRole("button", { name: "Zoom in" }).click();
      await timeline.getByText(/long task\(s\) in view/).waitFor();
    });
    process.stdout.write(
      `BENCH ui ${JSON.stringify({ startupMs, openMs, searchMs, domRows, traceOpenMs, fiveZoomsMs: zoomMs })}\n`,
    );
    expect(domRows).toBeLessThan(100);
  } finally {
    await app.close();
    rmSync(data, { recursive: true, force: true });
  }
});
