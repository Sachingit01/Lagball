// The debug views, live requests and audit settings in the packaged desktop app, against a real Chrome.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron, type ElectronApplication, type Page } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { STUDIO_FILL, startLab } from "../fixtures/lab.ts";
import { violations } from "./axe.ts";
import { packagedApp, REMOVE } from "./platform.ts";

const data = mkdtempSync(join(tmpdir(), "lagball-studio-"));
const shots = process.env.LAGBALL_SCREENSHOTS;
const errors: string[] = [];
const problems: string[] = [];
let app: ElectronApplication;
let page: Page;
let lab: Awaited<ReturnType<typeof startLab>>;

const nav = (name: string) =>
  page.getByRole("navigation", { name: "Modules" }).getByRole("button", { name, exact: true }).click();
const panel = (name: string) => page.locator(`section[aria-label="${name}"]`);
/** Checks a view while it shows real content, in both themes. */
async function inspect(name: string) {
  if (shots) await page.screenshot({ path: join(shots, `${name}.png`) });
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t;
    }, theme);
    problems.push(...(await violations(page)).map((v) => `${theme} ${name}: ${v}`));
  }
}
const tool = async (name: string) => {
  await nav("Browser");
  await page
    .getByRole("group", { name: "Tools" })
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click();
};
async function run(script: string) {
  const input = panel("Console").getByLabel("JavaScript to run in the page");
  await input.fill(script);
  await input.press("Enter");
}

beforeAll(async () => {
  lab = await startLab();
  app = await _electron.launch({
    executablePath: packagedApp,
    env: { ...process.env, LAGBALL_DATA_DIR: data } as Record<string, string>,
    chromiumSandbox: true,
  });
  page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  // Colors that are still changing would be judged halfway.
  await page.emulateMedia({ reducedMotion: "reduce" });
  page.on("dialog", (d) => void d.accept());
  await nav("Projects");
  const projects = panel("Projects");
  await projects.getByLabel("Project name").fill("TEST FIXTURE studio");
  await projects.getByRole("button", { name: "Create project" }).click();
  await projects.getByLabel("Environment name").fill("local");
  await projects.getByLabel("Base URL").fill(lab.url);
  await projects.getByRole("button", { name: "Add environment" }).click();
  await projects.getByRole("cell", { name: lab.url }).waitFor();
});
afterAll(async () => {
  await app.close();
  await lab.close();
  rmSync(data, REMOVE);
});

test("elements: open the browser, find an element and change its styles", async () => {
  await nav("Browser");
  await page.getByLabel("Page to open").fill("/studio");
  await page.getByRole("button", { name: "Open debug browser" }).click();
  await tool("Elements");
  const elements = panel("Elements");
  const tree = elements.getByRole("tree", { name: "Document" });
  await tree.getByRole("treeitem").filter({ hasText: "<body" }).waitFor({ timeout: 30_000 });
  await elements.getByLabel("Find an element").fill("#card");
  await elements.getByRole("button", { name: "Find", exact: true }).click();
  const card = tree.getByRole("treeitem", { selected: true });
  await expect.poll(() => card.innerText()).toContain('id="card"');

  const rule = elements.getByRole("region", { name: "Rule .card", exact: true }).last();
  await rule.getByLabel("Value of color").fill("rgb(9, 8, 7)");
  await rule.getByLabel("Value of color").press("Enter");
  await rule.getByLabel("Add a declaration to .card").fill("letter-spacing: 3px");
  await rule.getByLabel("Add a declaration to .card").press("Enter");
  await expect.poll(() => rule.getByLabel("Value of letter-spacing").inputValue()).toBe("3px");
  await inspect("elements");
  await elements.getByRole("button", { name: "Computed", exact: true }).click();
  await elements.getByLabel("Filter computed styles").fill("letter-spacing");
  await elements.getByRole("cell", { name: "3px", exact: true }).waitFor();
  await elements.getByLabel("Filter computed styles").fill("color");
  await elements.getByRole("cell", { name: "rgb(9, 8, 7)" }).first().waitFor();

  // Arrow keys walk the tree.
  await card.focus();
  await page.keyboard.press("ArrowRight");
  await tree.getByRole("treeitem").filter({ hasText: "Card text" }).waitFor();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => tree.getByRole("treeitem", { selected: true }).innerText()).toContain("Card text");
  // Without a window the page is picked from in the app, where it is mirrored.
  await nav("Browser");
  await page.getByRole("button", { name: "Choose in the page" }).click();
  await page.getByRole("button", { name: "Click an element in the page" }).waitFor();
  // The lower corner is below the content on every system, so the choice is the document, not an element in it.
  const mirror = panel("Browser").getByLabel("Page", { exact: true });
  const box = await mirror.boundingBox();
  await mirror.click({ position: { x: (box?.width ?? 0) - 6, y: (box?.height ?? 0) - 6 } });
  await page.getByRole("button", { name: "Choose in the page" }).waitFor();
  await tool("Elements");
  await expect.poll(async () => (await card.innerText()).split("\n")[0]).toMatch(/<(html|body)/);

  expect(await page.getByRole("button", { name: "Record", exact: true }).isDisabled()).toBe(true);
});

test("console: run code, open a result and see errors", async () => {
  await tool("Console");
  const log = panel("Console").getByRole("list", { name: "Console messages" });
  await run("({ name: 'pen', price: { value: 3 } })");
  await log.getByRole("button", { name: /name: "pen"/ }).click();
  await log.getByRole("button", { name: /^price/ }).click();
  await log.getByText("value: 3", { exact: true }).waitFor();
  await run("console.warn('careful'); setTimeout(() => { throw new Error('fixture failure') })");
  await log.getByText(/Error: fixture failure/).waitFor();
  await panel("Console").getByLabel("Filter by level").selectOption("warning");
  await log.getByText("careful").waitFor();
  expect(await log.getByRole("listitem").count()).toBe(1);
  await panel("Console").getByLabel("Filter by level").selectOption("");
  await inspect("console");
});

test("sources: stop in the original file, look at a variable and continue", async () => {
  await tool("Sources");
  const sources = panel("Sources");
  await sources.getByRole("button", { name: "Original files of studio.js" }).click();
  await sources.getByRole("button", { name: "src/counter.ts" }).click();
  await sources.getByRole("button", { name: "Breakpoint on line 4" }).click();
  await sources.getByRole("list", { name: "Breakpoints" }).getByText("src/counter.ts:4").waitFor();
  await tool("Console");
  await run("add(5)");
  // A pause opens the view by itself.
  await sources
    .getByText(/^Paused/)
    .first()
    .waitFor();
  await sources.getByRole("button", { name: /^local/ }).click();
  await sources.getByText("step: 5", { exact: true }).waitFor();
  await expect.poll(() => sources.locator('[aria-current="step"]').innerText()).toContain("total = next");
  await inspect("sources");
  await sources.getByRole("button", { name: "Step over" }).click();
  await expect.poll(() => sources.locator('[aria-current="step"]').innerText()).toContain("return next");
  await sources.getByRole("button", { name: "Resume" }).click();
  await expect.poll(() => sources.getByRole("button", { name: "Resume" }).isDisabled()).toBe(true);
  await sources.getByRole("button", { name: "Remove breakpoint src/counter.ts:4" }).click();
});

test("application: storage is listed, changed and cleared", async () => {
  await tool("Console");
  await run(`await ${STUDIO_FILL}`);
  await panel("Console").getByText("filled", { exact: true }).waitFor();
  await tool("Application");
  const application = panel("Application");
  await application.getByRole("cell", { name: "fixture-session" }).waitFor();
  await application.getByRole("button", { name: /^Local storage/ }).click();
  await application.getByLabel("Value of theme").fill("light");
  await application.getByLabel("Value of theme").press("Enter");
  await application.getByRole("button", { name: /^IndexedDB/ }).click();
  await application.getByRole("button", { name: "carts", exact: true }).click();
  await application.getByRole("button", { name: /id: 7/ }).waitFor();
  await inspect("application");
  await application.getByRole("button", { name: /^Service workers/ }).click();
  await application.getByRole("cell", { name: /studio-worker\.js/ }).waitFor();
  await tool("Console");
  await run("localStorage.theme + '!'");
  await panel("Console").getByText("light!", { exact: true }).waitFor();
  await tool("Application");
  await application.getByRole("button", { name: "Clear site data" }).click();
  await application.getByRole("button", { name: "Cookies (0)" }).waitFor();
});

test("network: live requests with their content and caching", async () => {
  await tool("Network");
  const network = panel("Network");
  // At the smallest window the list must still show requests, not only the summary above it.
  const resize = (width: number, height: number) =>
    app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0]?.setContentSize(w, h), [
      width,
      height,
    ] as const);
  await resize(1024, 600);
  const list = network.getByRole("table", { name: "Network requests" }).locator("..");
  await expect.poll(async () => (await list.boundingBox())?.height).toBeGreaterThanOrEqual(150);
  await resize(1366, 850);
  await network
    .getByRole("button", { name: /studio\.css/ })
    .first()
    .click();
  const full = network.getByRole("region", { name: "Selected request" });
  await full.getByRole("button", { name: "Response", exact: true }).click();
  await full.getByText("#card { padding: 8px 12px; }").waitFor();
  await network.getByRole("button", { name: "Caching", exact: true }).click();
  await network
    .getByRole("row", { name: /studio\.css.*Never reused.*Downloaded again on every visit/ })
    .first()
    .waitFor();
  await inspect("network-live");
});

test("conditions change the open page, and closing the browser frees the app", async () => {
  await tool("Console");
  const browser = panel("Browser");
  const conditions = browser.getByRole("button", { name: "Conditions", exact: true });
  await conditions.click();
  await browser.getByRole("combobox", { name: "Device", exact: true }).selectOption("mobile");
  await browser.getByRole("combobox", { name: "Color scheme" }).selectOption("dark");
  await expect.poll(() => conditions.getAttribute("title")).toContain("2 changed");
  await inspect("debug-conditions");
  await run("innerWidth >= 412 && matchMedia('(prefers-color-scheme: dark)').matches + ' scheme'");
  await panel("Console").getByText("true scheme", { exact: true }).waitFor();
  await browser.getByRole("button", { name: "Close browser" }).click();
  await browser.getByRole("button", { name: "Open debug browser" }).waitFor();
  await expect.poll(() => page.getByRole("button", { name: "Record", exact: true }).isEnabled()).toBe(true);
});

test("audit: own throttling, opportunities and affected files", async () => {
  await nav("Audit");
  const audit = panel("Audit");
  await panel("Audit").getByLabel("Throttling").selectOption("devtools");
  await audit.getByLabel("Own values").check();
  await audit.getByLabel("Latency (ms)").fill("40");
  await audit.getByLabel("Download (kbps)").fill("9000");
  await page.getByLabel("Page to open").fill("/shop");
  await page.locator('[data-tour="audit"]').click();
  await audit.getByRole("table", { name: "Opportunities" }).waitFor({ timeout: 90_000 });
  await audit.getByText(/devtools throttling/).waitFor();
  await inspect("audit");
  expect(errors).toEqual([]);
  expect([...new Set(problems)]).toEqual([]);
});
