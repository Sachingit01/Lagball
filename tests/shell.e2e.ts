// First run, the tour, "Fix with AI" and the data folder of earlier versions, in the packaged app.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron, type ElectronApplication, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startFixture } from "../fixtures/site.ts";
import { violations } from "./axe.ts";
import { packagedApp, REMOVE } from "./platform.ts";

const data = mkdtempSync(join(tmpdir(), "lagball-shell-"));
let app: ElectronApplication;
let page: Page;
let fixture: Awaited<ReturnType<typeof startFixture>>;

const launch = (env: Record<string, string>) =>
  _electron.launch({
    executablePath: packagedApp,
    env: { ...process.env, ...env } as Record<string, string>,
    chromiumSandbox: true,
  });
const nav = (name: string) =>
  page.getByRole("navigation", { name: "Modules" }).getByRole("button", { name, exact: true }).click();

beforeAll(async () => {
  fixture = await startFixture();
  app = await launch({ LAGBALL_DATA_DIR: data });
  page = await app.firstWindow();
  await page.emulateMedia({ reducedMotion: "reduce" });
});
afterAll(async () => {
  await app.close();
  await fixture.close();
  rmSync(data, REMOVE);
});

test("the tour walks through the app and returns to where it started", async () => {
  await nav("Sessions");
  await page.getByRole("button", { name: "Take the tour" }).click();
  const tour = page.getByRole("dialog");
  await tour.getByText(/^1 of /).waitFor();
  expect(await violations(page)).toEqual([]);
  await tour.getByRole("button", { name: "Next" }).click();
  await tour.getByText(/^2 of /).waitFor();
  await page.keyboard.press("Escape");
  await expect.poll(() => page.getByRole("dialog").count()).toBe(0);
  await page.locator('section[aria-label="Sessions"]').waitFor();
});

test("an address of this computer without a scheme is opened over http, and its findings become a prompt", async () => {
  await nav("Overview");
  await page.getByLabel("Address (only sites").fill(new URL(fixture.url).host);
  await page.getByRole("button", { name: "Record it" }).click();
  await page.getByRole("button", { name: "Stop", exact: true }).click({ timeout: 30_000 });
  await page
    .getByRole("status")
    .filter({ hasText: /^Ready$/ })
    .waitFor({ timeout: 60_000 });
  await nav("Projects");
  await page.getByRole("cell", { name: new URL(fixture.url).origin }).waitFor();

  await nav("Findings");
  await page
    .locator('section[aria-label="Findings"]')
    .getByRole("button", { name: /^Fix with AI/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Fix with AI" });
  await dialog.getByRole("region", { name: "Prompt" }).getByText("found by Lagball").waitFor();
  expect(await violations(page)).toEqual([]);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect.poll(() => page.getByRole("dialog").count()).toBe(0);
});

// Electron takes its data folder from XDG_CONFIG_HOME on Linux only, so only there can this run on a throwaway folder.
test.runIf(process.platform === "linux")("the folder of PULSE stays in use", async () => {
  const config = mkdtempSync(join(tmpdir(), "lagball-config-"));
  mkdirSync(join(config, "PULSE"));
  const old = await launch({ XDG_CONFIG_HOME: config, LAGBALL_DATA_DIR: "" });
  expect(await old.evaluate(({ app: electron }) => electron.getPath("userData"))).toBe(join(config, "PULSE"));
  await old.close();
  rmSync(config, REMOVE);
});
