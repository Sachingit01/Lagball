// Checks the built site in Chrome. Run `pnpm build` first.
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { after, before, describe, test } from "node:test";
import { type Browser, type BrowserContextOptions, chromium, type Page } from "playwright";

const PORT = 4319;
const ORIGIN = `http://localhost:${PORT}`;
const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 360, height: 780 };
// Small machines, such as hosted runners, get fewer tests and tabs at a time.
const CORES = availableParallelism();
const TESTS = CORES >= 8 ? 3 : 1;
const TABS = CORES >= 8 ? 4 : 2;
let server: ChildProcess;
let browser: Browser;
let pages: string[];

before(async () => {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
    stdio: "inherit",
  });
  const deadline = Date.now() + 20_000;
  for (;;) {
    const ready = await fetch(`${ORIGIN}/robots.txt`).then(
      (r) => r.ok,
      () => false,
    );
    if (ready) break;
    if (Date.now() > deadline) throw new Error("The site did not start. Was it built?");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const sitemap = await (await fetch(`${ORIGIN}/sitemap.xml`)).text();
  pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1] ?? "").pathname);
  pages.push("/contributing", "/troubleshooting");
  browser = await chromium.launch({ channel: "chrome" });
});
after(async () => {
  await browser?.close();
  server?.kill();
});

async function withPage(options: BrowserContextOptions, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ viewport: DESKTOP, ...options });
  context.setDefaultTimeout(30_000);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  try {
    await use(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

/** Checks all pages with a few tabs at a time. */
async function eachPage(options: BrowserContextOptions, check: (page: Page, path: string) => Promise<void>) {
  const queue = [...pages];
  await Promise.all(
    Array.from({ length: TABS }, () =>
      withPage(options, async (page) => {
        for (let path = queue.shift(); path; path = queue.shift()) {
          await page.goto(ORIGIN + path);
          await check(page, path);
        }
      }),
    ),
  );
}

async function violations(page: Page): Promise<string[]> {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: typeof import("axe-core") }).axe;
    const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
    const { violations } = await axe.run(document, { runOnly: tags });
    return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  });
}

describe("the built site", { concurrency: TESTS }, () => {
  for (const [name, options] of [
    ["light theme", { colorScheme: "light" }],
    ["dark theme", { colorScheme: "dark" }],
    ["phone", { colorScheme: "dark", viewport: PHONE }],
  ] as const)
    test(`every page passes axe and fits the window: ${name}`, () =>
      eachPage({ ...options, reducedMotion: "reduce" }, async (page, path) => {
        assert.deepEqual(await violations(page), [], path);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 0, `${path} is ${overflow} px too wide`);
      }));

  test("every page has its own title, description, canonical address and one main heading", async () => {
    const titles = new Set<string>();
    await eachPage({}, async (page, path) => {
      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      const description = await page.locator('meta[name="description"]').getAttribute("content");
      assert.ok(canonical && description, path);
      assert.ok(
        await page.locator('meta[property="og:image"]').getAttribute("content"),
        `${path} has no sharing image`,
      );
      assert.equal(await page.locator("h1").count(), 1, path);
      if (new URL(canonical).pathname === path) {
        const title = await page.title();
        assert.ok(!titles.has(title), `"${title}" is used twice`);
        titles.add(title);
      }
    });
  });

  test("internal links and anchors work", async () => {
    const links = new Map<string, string>();
    const ids = new Map<string, Set<string>>();
    await eachPage({}, async (page, path) => {
      const found = await page.evaluate(() => ({
        links: [...document.querySelectorAll("a")].map((a) => a.href),
        ids: [...document.querySelectorAll("[id]")].map((e) => e.id),
      }));
      ids.set(path, new Set(found.ids));
      for (const link of found.links) if (link.startsWith(ORIGIN)) links.set(link, path);
    });
    for (const [link, from] of links) {
      const { pathname, hash } = new URL(link);
      const target = ids.get(pathname);
      assert.ok(target, `${from} links to ${pathname}`);
      if (hash) assert.ok(target.has(decodeURIComponent(hash.slice(1))), `${from} links to ${pathname}${hash}`);
    }
  });

  test("search opens with the keyboard and leads to a heading", () =>
    withPage({}, async (page) => {
      await page.goto(ORIGIN);
      // The shortcut works as soon as the page is interactive.
      const input = page.getByPlaceholder("Search the documentation");
      await assert.doesNotReject(async () => {
        for (let i = 0; i < 20 && !(await input.isVisible()); i++) {
          await page.keyboard.press("Control+k");
          await page.waitForTimeout(250);
        }
        await input.fill("exit codes");
        await page.getByRole("option").first().waitFor();
        await page.keyboard.press("Enter");
        await page.waitForURL("**/docs/command-line#exit-codes");
        await page.waitForFunction(() => document.title.startsWith("Command line"));
      });
      await page.keyboard.press("Control+k");
      await input.fill("zzzz");
      await page.getByText('Nothing found for "zzzz"').waitFor();
      assert.deepEqual(await violations(page), []);
      await page.keyboard.press("Escape");
      await input.waitFor({ state: "hidden" });
    }));

  test("the menu on a phone opens, passes axe and closes after a choice", () =>
    withPage({ viewport: PHONE, reducedMotion: "reduce" }, async (page) => {
      await page.goto(ORIGIN);
      await page.getByRole("button", { name: "Open the menu" }).click();
      const menu = page.getByRole("dialog", { name: "Menu" });
      await menu.waitFor();
      assert.deepEqual(await violations(page), []);
      await menu.getByRole("link", { name: "Changelog" }).click();
      await page.waitForURL("**/changelog");
      await menu.waitFor({ state: "hidden" });
    }));

  test("the theme can be changed and is remembered", () =>
    withPage({ colorScheme: "light" }, async (page) => {
      await page.goto(ORIGIN);
      await page.getByRole("button", { name: /Switch between light/ }).click();
      await page.locator("html.dark").waitFor();
      await page.reload();
      await page.locator("html.dark").waitFor();
    }));

  test("the demonstrations react to the keyboard", () =>
    withPage({ reducedMotion: "reduce" }, async (page) => {
      await page.goto(ORIGIN);
      const field = page.getByRole("slider", { name: /Moment in the loading/ });
      await field.focus();
      await page.keyboard.press("Home");
      assert.match((await field.getAttribute("aria-valuetext")) ?? "", /^0 milliseconds\. Nothing on the screen yet/);

      await page.getByRole("button", { name: /^\/missing/ }).press("Enter");
      await page.getByText("The file does not exist.").waitFor();

      await page.getByRole("tab", { name: "Live" }).focus();
      await page.keyboard.press("ArrowRight");
      await page.getByRole("heading", { name: "What happened at the same time?" }).waitFor();

      await page.getByRole("radio", { name: "INP" }).check();
      await page.getByText("unchanged 0.0%").waitFor();

      const limit = page.getByRole("slider", { name: "LCP must not be above" });
      await limit.fill("200");
      await page.getByText("fail, exit code 2").waitFor({ state: "hidden" });
    }));

  test("downloads mark the visitor's system and list every build", async () => {
    for (const [userAgent, system, button] of [
      ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/150.0", "Windows", "Download for Windows"],
      ["Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) Firefox/150.0", "macOS", "Download for Apple silicon"],
      ["Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)", null, null],
    ])
      await withPage({ userAgent: userAgent ?? "" }, async (page) => {
        // As in browsers that do not offer client hints.
        await page.addInitScript(() => Object.defineProperty(navigator, "userAgentData", { value: undefined }));
        await page.goto(`${ORIGIN}/downloads`);
        if (!system) {
          await page.getByText("There is no build for this device").waitFor();
          assert.equal(await page.getByText("Your system").count(), 0);
          return;
        }
        const card = page.getByRole("article", { name: system });
        await card.getByText("Your system").waitFor();
        await card.getByRole("link", { name: button ?? "", exact: true }).waitFor();
        assert.equal(await page.getByText("Your system").count(), 1);
        assert.equal(await page.locator("article a[download]").count(), 4, "one download icon per build");
      });
  });

  test("an unknown address answers with 404 and a way back", async () => {
    const response = await fetch(`${ORIGIN}/docs/unknown`);
    assert.equal(response.status, 404);
    assert.match(await response.text(), /There is nothing at this address/);
  });

  test("the content is readable without JavaScript", () =>
    withPage({ javaScriptEnabled: false }, async (page) => {
      await page.goto(ORIGIN);
      assert.ok(await page.getByRole("heading", { level: 1 }).isVisible());
      await page.goto(`${ORIGIN}/downloads`);
      assert.ok(
        await page
          .getByRole("link", { name: /setup\.exe/ })
          .first()
          .isVisible(),
      );
    }));
});
