// The debug browser against real Chrome: every value checked here was read from the running page.

import {
  type CommandInput,
  DEFAULT_CAPTURE,
  DEFAULT_DEBUG,
  type DebugConditions,
  type DebugState,
} from "@lagball/contracts";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { STUDIO_FILL, STUDIO_SOURCE } from "../fixtures/lab.ts";
import { launchBrowser } from "../packages/browser-manager/src/index.ts";
import { createDebugSession } from "../packages/debugger/src/index.ts";
import { labEngine } from "./lab-engine.ts";
import { descendants } from "./platform.ts";

const chromeProcesses = () => descendants("--remote-debugging-pipe");

let lab: Awaited<ReturnType<typeof labEngine>>;
beforeAll(async () => {
  lab = await labEngine();
});
afterEach(() => lab.call("debug.stop", {}));
afterAll(() => lab.close());

const open = (path = "/studio", change: Partial<DebugConditions> = {}) =>
  lab.call("debug.start", {
    ...lab.at(path),
    conditions: { ...DEFAULT_DEBUG, ...change },
    headless: true,
    persistProfile: false,
  });
const read = async (expression: string) => (await lab.call("debug.evaluate", { expression, frameId: null })).value.text;
async function loaded(path = "/studio", change: Partial<DebugConditions> = {}) {
  await open(path, change);
  await expect.poll(() => read("document.readyState")).toBe("complete");
}
async function reload() {
  await read("window.before = true");
  await lab.call("debug.navigate", { to: "reload" });
  await expect.poll(() => read("typeof before + document.readyState").catch(() => "")).toBe("undefinedcomplete");
}
async function state(): Promise<DebugState> {
  const now = await lab.call("debug.state", {});
  if (!now) throw new Error("the debug browser is closed");
  return now;
}
const entries = () => lab.events.flatMap((e) => (e.type === "debug" ? e.entries : []));
const change = (input: CommandInput<"application.change">) => lab.call("application.change", input);
async function find(query: string): Promise<number> {
  const [path] = await lab.call("dom.search", { query });
  const id = path?.at(-1);
  if (id === undefined) throw new Error(`${query} was not found`);
  return id;
}
async function pausedState() {
  await expect.poll(async () => (await state()).paused !== null).toBe(true);
  const { paused } = await state();
  if (!paused) throw new Error("not paused");
  return paused;
}

test("only one browser job runs at a time, and closing ends the session", async () => {
  await loaded();
  await expect(open()).rejects.toThrow(/debug browser is already running/);
  await expect(lab.record("/studio")).rejects.toThrow(/debug browser is already running/);
  await expect(lab.call("projects.delete", { id: lab.projectId })).rejects.toThrow(/Close the debug browser/);
  await lab.call("debug.stop", {});
  expect(await lab.call("debug.state", {})).toBeNull();
  expect(lab.events.at(-1)).toEqual({ type: "debug", state: null, entries: [], dropped: 0 });
  await expect(lab.call("dom.children", { id: null })).rejects.toThrow(/No debug browser is open/);
});

test("a browser that ends by itself ends the session", async () => {
  await loaded();
  for (const pid of chromeProcesses()) process.kill(pid, "SIGKILL");
  await expect.poll(() => lab.call("debug.state", {})).toBeNull();
  await loaded();
});

test("closing Lagball closes the debug browser, even while the page is paused", async () => {
  const other = await labEngine();
  try {
    await other.call("debug.start", {
      ...other.at("/studio"),
      conditions: DEFAULT_DEBUG,
      headless: true,
      persistProfile: false,
    });
    const paused = other.call("debug.evaluate", { expression: "debugger", frameId: null }).catch(() => null);
    await expect.poll(async () => (await other.call("debug.state", {}))?.paused?.reason).toBeTruthy();
    expect(chromeProcesses().length).toBeGreaterThan(0);
    await other.close();
    await paused;
    expect(chromeProcesses()).toEqual([]);
  } catch (error) {
    await other.close();
    throw error;
  }
});

test("a page that cannot be opened leaves no browser behind", async () => {
  const { id } = await lab.call("environments.create", {
    projectId: lab.projectId,
    name: "closed port",
    baseUrl: "http://127.0.0.1:1",
  });
  const input = { projectId: lab.projectId, environmentId: id, path: "/" };
  await expect(
    lab.call("debug.start", { ...input, conditions: DEFAULT_DEBUG, headless: true, persistProfile: false }),
  ).rejects.toThrow(/Could not open the page/);
  expect(await lab.call("debug.state", {})).toBeNull();
});

test("elements: tree, search, shadow roots, HTML editing and live changes", async () => {
  await loaded();
  const top = await lab.call("dom.children", { id: null });
  expect(top.node.kind).toBe("document");
  const html = top.children.find((n) => n.kind === "element");
  if (!html) throw new Error("no html element");
  expect((await lab.call("dom.children", { id: html.id })).children.map((n) => n.name)).toEqual(["head", "body"]);

  const [path] = await lab.call("dom.search", { query: "#label" });
  expect(path?.slice(0, 2)).toEqual([top.node.id, html.id]);
  const inner = await lab.call("dom.search", { query: "#inner" });
  const host = await lab.call("dom.children", { id: await find("#host") });
  expect(host.children[0]).toMatchObject({ kind: "shadow" });
  expect(inner[0]).toContain(host.children[0]?.id);

  const card = await find("#card");
  expect((await lab.call("dom.children", { id: card })).children).toMatchObject([
    { name: "span", onlyText: "Card text" },
  ]);
  const label = await find("#label");
  await lab.call("dom.setHtml", { id: label, html: '<b id="label" title="new">Changed</b>' });
  expect(await read("label.outerHTML")).toBe('<b id="label" title="new">Changed</b>');
  expect(await find("#label")).not.toBe(label);

  await lab.call("dom.children", { id: card });
  const { domVersion } = await state();
  await read("grow.click()");
  await expect.poll(async () => (await state()).domVersion).toBeGreaterThan(domVersion);
  expect((await lab.call("dom.children", { id: card })).children.map((n) => n.name)).toEqual(["b", "p"]);
});

test("styles: cascade, computed values, box, listeners and live edits", async () => {
  await loaded();
  const id = await find("#card");
  const details = await lab.call("dom.details", { id });
  const computed = new Map(details.computed);
  expect(computed.get("padding-left")).toBe("12px");
  expect(computed.get("color")).toBe("rgb(10, 20, 30)");
  expect(details.box).toMatchObject({ padding: "8px 12px 8px 12px", border: "2px 2px 2px 2px" });

  const rule = (selector: string, context = 0) =>
    details.rules.find((r) => r.selector === selector && r.context.length === context);
  expect(rule("#card")?.declarations).toMatchObject([{ name: "padding", value: "8px 12px", overridden: false }]);
  expect(rule(".card")?.declarations).toMatchObject([
    { name: "color", overridden: false },
    { name: "padding", overridden: true },
  ]);
  expect(rule(".card", 1)?.context[0]).toContain("min-width: 100px");
  expect(details.rules.indexOf(rule("#card") as never)).toBeLessThan(details.rules.indexOf(rule(".card") as never));

  const { range, declarations } = rule(".card") ?? {};
  if (!range || !declarations) throw new Error("the rule cannot be edited");
  await lab.call("dom.setRule", {
    range,
    declarations: [
      { name: "color", value: "rgb(9, 9, 9)", important: false, enabled: true },
      { name: "padding", value: "4px", important: false, enabled: false },
      { name: "margin", value: "5px", important: true, enabled: true },
    ],
  });
  expect(await read("getComputedStyle(card).color + getComputedStyle(card).margin")).toBe("rgb(9, 9, 9)5px");
  const after = (await lab.call("dom.details", { id })).rules.find((r) => r.selector === ".card" && !r.context.length);
  expect(after?.declarations).toMatchObject([
    { name: "color", enabled: true },
    { name: "padding", value: "4px", enabled: false },
    { name: "margin", value: "5px", important: true },
  ]);

  const inline = (await lab.call("dom.details", { id })).rules[0];
  if (!inline?.range) throw new Error("no style attribute");
  const added = [{ name: "opacity", value: "0.5", important: false, enabled: true }];
  await lab.call("dom.setRule", { range: inline.range, declarations: added });
  expect(await read("getComputedStyle(card).opacity")).toBe("0.5");

  const button = await lab.call("dom.details", { id: await find("#add") });
  expect(button.accessibility).toEqual({ role: "button", name: "Add one", ignored: false });
  expect(button.listeners).toMatchObject([{ type: "click", place: { url: expect.stringContaining("/studio") } }]);
  expect(await read("$0.id")).toBe("add");
});

test("console: messages, errors, results, objects and top-level await", async () => {
  await loaded();
  await read('console.warn("%s has %d", "cart", 3, { deep: { value: 1 } })');
  await read('setTimeout(() => { throw new TypeError("fixture failure") })');
  await read('fetch("/missing-file")');
  await expect.poll(() => entries().some((e) => e.kind === "exception")).toBe(true);
  await expect
    .poll(() => entries().some((e) => e.kind === "browser" && /404/.test(e.values[0]?.text ?? "")))
    .toBe(true);
  const warning = entries().find((e) => e.level === "warning");
  expect(warning?.values.map((v) => v.text)).toEqual(["cart has 3", "{deep: Object}"]);
  const objectId = warning?.values[1]?.objectId;
  if (!objectId) throw new Error("the object cannot be opened");
  const [deep] = await lab.call("debug.properties", { objectId });
  expect(deep).toMatchObject({ name: "deep", value: { text: "{value: 1}" } });
  expect(entries().find((e) => e.kind === "exception")?.values[0]?.text).toMatch(/^TypeError: fixture failure/);

  expect(await read("const once = 20; once + 1")).toBe("21");
  expect(await read("const once = 30; await Promise.resolve(once)")).toBe("30");
  expect(await read("[1, 'two', null]")).toBe('Array(3) [1, "two", null]');
  expect(await read("new Map([[1, 2]])")).toContain("Map(1)");
  const failed = await lab.call("debug.evaluate", { expression: "nothing.here", frameId: null });
  expect(failed).toMatchObject({ failed: true, value: { type: "error" } });
  await lab.call("debug.clearConsole", {});
  await expect(lab.call("debug.properties", { objectId })).rejects.toThrow();
});

test("sources: a breakpoint in the original file, scopes, stepping and reload", async () => {
  await loaded();
  const script = (await lab.call("sources.list", {})).find((s) => s.url.endsWith("/studio.js"));
  if (!script) throw new Error("script is not listed");
  const scriptId = script.id;
  const [file] = await lab.call("sources.originals", { scriptId });
  if (!file) throw new Error("no original file");
  expect(file).toBe("src/counter.ts");
  expect((await lab.call("sources.text", { scriptId, file })).text).toBe(STUDIO_SOURCE);
  expect((await lab.call("sources.text", { scriptId, file: null })).text).toContain("/* generated */");

  const point = await lab.call("breakpoints.add", { scriptId, file, line: 3, condition: "" });
  expect(point).toMatchObject({ line: 5, original: { file, line: 3 }, bound: true });

  const click = lab.call("debug.evaluate", { expression: "add(5)", frameId: null });
  const paused = await pausedState();
  const [frame] = paused.frames;
  if (!frame) throw new Error("no frame");
  expect(paused.reason).toBe("breakpoint");
  expect(frame).toMatchObject({ name: "add", place: { line: 5 } });
  await expect.poll(async () => (await state()).paused?.frames[0]?.original).toEqual({ file, line: 3 });
  const local = frame.scopes.find((s) => s.type === "local")?.value.objectId;
  if (!local) throw new Error("no local scope");
  const names = Object.fromEntries(
    (await lab.call("debug.properties", { objectId: local })).map((p) => [p.name, p.value.text]),
  );
  expect(names).toMatchObject({ step: "5", next: "5" });
  const inFrame = await lab.call("debug.evaluate", { expression: "step * 10", frameId: frame.id });
  expect(inFrame.value.text).toBe("50");

  await lab.call("debugger.control", { action: "over" });
  await expect.poll(async () => (await state()).paused?.frames[0]?.place.line).toBe(6);
  await lab.call("debugger.control", { action: "resume" });
  expect((await click).value.text).toBe("5");
  await expect(lab.call("debugger.control", { action: "over" })).rejects.toThrow(/not paused/);

  await reload();
  expect((await state()).breakpoints).toMatchObject([{ id: point.id, bound: true }]);
  await lab.call("breakpoints.remove", { id: point.id });
  expect(await read("add(2)")).toBe("2");
});

test("sources: conditions, exceptions, and reloading or closing while paused", async () => {
  await loaded();
  const script = (await lab.call("sources.list", {})).find((s) => s.url.endsWith("/studio.js"));
  if (!script) throw new Error("script is not listed");
  await lab.call("breakpoints.add", { scriptId: script.id, file: null, line: 5, condition: "step === 9" });
  expect(await read("add(1)")).toBe("1");
  const click = read("add(9)").catch(() => "gone");
  await pausedState();
  await lab.call("debug.navigate", { to: "reload" });
  await click;
  await expect.poll(async () => (await state()).paused).toBeNull();

  await lab.call("debugger.pauseOn", { mode: "uncaught" });
  await expect.poll(() => read("document.readyState")).toBe("complete");
  await read('setTimeout(() => { throw new Error("stop here") })');
  expect((await pausedState()).detail).toContain("stop here");
  await lab.call("debug.stop", {});
  expect(await lab.call("debug.state", {})).toBeNull();
});

test("application: every kind of storage is read and changed", async () => {
  await loaded();
  expect(await read(`await ${STUDIO_FILL}`)).toBe("filled");
  const all = await lab.call("application.get", {});
  expect(all.local).toEqual([["theme", "dark"]]);
  expect(all.session).toEqual([["step", "2"]]);
  expect(all.cookies.map((c) => [c.name, c.httpOnly]).sort()).toEqual([
    ["plain", false],
    ["session", true],
  ]);
  expect(all.databases).toEqual([{ name: "shop", version: 3, stores: [{ name: "carts", records: 1 }] }]);
  expect(all.caches.map((c) => c.name)).toEqual(["pages"]);
  expect(all.workers).toMatchObject([{ script: expect.stringContaining("/studio-worker.js") }]);
  expect(all.quotaBytes).toBeGreaterThan(0);

  const { records } = await lab.call("application.records", { database: "shop", store: "carts", skip: 0 });
  expect(records[0]).toMatchObject({ key: { text: "7" }, value: { text: "{id: 7, items: Array(1)}" } });
  const cacheId = all.caches[0]?.id ?? "";
  const cached = await lab.call("application.cached", { cacheId, skip: 0 });
  expect(cached).toMatchObject({ total: 1, entries: [{ url: expect.stringContaining("/studio.css"), status: 200 }] });

  await change({ action: "set-item", area: "local", key: "theme", value: "light" });
  expect(await read("localStorage.theme")).toBe("light");
  await change({ action: "remove-item", area: "session", key: "step" });
  const cookie = all.cookies.find((c) => c.httpOnly);
  await change({ action: "delete-cookie", name: "session", domain: cookie?.domain ?? "", path: "/" });
  await change({ action: "clear-store", database: "shop", store: "carts" });
  await change({ action: "unregister-worker", scope: all.workers[0]?.scope ?? "" });
  const less = await lab.call("application.get", {});
  expect(less).toMatchObject({ session: [], databases: [{ stores: [{ records: 0 }] }] });
  expect(less.cookies.map((c) => c.name)).toEqual(["plain"]);
  await expect.poll(async () => (await lab.call("application.get", {})).workers).toEqual([]);

  await read('sessionStorage.setItem("again", "1")');
  await change({ action: "clear-all" });
  const none = await lab.call("application.get", {});
  expect(none).toMatchObject({ cookies: [], local: [], session: [], databases: [], caches: [] });
});

test("traffic: full headers, bodies, sent data and clearing", async () => {
  await loaded();
  await read('await fetch("/api/login", { method: "POST", body: "password=wrong" })');
  await expect.poll(async () => (await lab.call("traffic.list", {})).some((r) => r.status === 401)).toBe(true);
  const rows = await lab.call("traffic.list", {});
  const css = rows.find((r) => r.url.endsWith("/studio.css"));
  const post = rows.find((r) => r.method === "POST");
  const page = rows.find((r) => r.type === "Document");
  if (!css || !post || !page) throw new Error("requests are missing");
  const style = await lab.call("traffic.get", { requestId: css.requestId });
  expect(style.body).toMatchObject({ base64: false, truncated: false, text: expect.stringContaining("#card") });
  expect((await lab.call("traffic.get", { requestId: post.requestId })).postData).toBe("password=wrong");
  const headers = Object.entries((await lab.call("traffic.get", { requestId: page.requestId })).responseHeaders);
  expect(headers.find(([name]) => name.toLowerCase() === "set-cookie")?.[1]).toContain("fixture-session");
  await lab.call("traffic.clear", {});
  expect(await lab.call("traffic.list", {})).toEqual([]);
  expect((await state()).requests).toBe(0);
});

test("conditions: device, media, network, cache and script switches act on the open page", async () => {
  await loaded();
  const set = (next: Partial<DebugConditions>) => lab.call("debug.conditions", { ...DEFAULT_DEBUG, ...next });
  expect(await read("innerWidth")).toBe("1366");
  await set({ device: "mobile", colorScheme: "dark", reducedMotion: true });
  await reload();
  expect(await read("innerWidth + (/Mobile/.test(navigator.userAgent) ? ' mobile' : '')")).toBe("412 mobile");
  expect(await read("getComputedStyle(card).color")).toBe("rgb(200, 210, 220)");
  expect(await read("matchMedia('(prefers-reduced-motion: reduce)').matches")).toBe("true");
  await set({ print: true });
  expect(await read("getComputedStyle(card).color")).toBe("rgb(0, 0, 0)");
  await set({ network: "offline" });
  expect(await read("navigator.onLine")).toBe("false");
  expect(await read("await fetch('/studio.css').then((r) => r.status, () => 'no network')")).toBe("no network");
  await set({ network: "slow3g" });
  const slow = "const t = performance.now(); await fetch('/studio.css?slow'); performance.now() - t";
  expect(Number(await read(slow))).toBeGreaterThan(350);
  await set({
    paintRects: true,
    layoutShifts: true,
    layerBorders: true,
    scrollBottlenecks: true,
    fpsMeter: true,
    vision: "deuteranopia",
  });
  await set({});
  expect(await read("navigator.onLine && await fetch('/studio.css').then((r) => r.status)")).toBe("200");
  expect((await state()).conditions).toEqual(DEFAULT_DEBUG);
});

test("choosing an element on the page reports the path to it", async () => {
  const conditions = DEFAULT_DEBUG;
  const browser = await launchBrowser({ config: { ...DEFAULT_CAPTURE, headless: true }, profileDir: lab.dir });
  try {
    const session = await createDebugSession(browser, { conditions, headless: true }, () => {});
    await browser.page.goto(`${lab.lab.url}studio`);
    const [path] = await session.dom.search("#add");
    await session.pick(true);
    // A click that the browser itself turns into a choice: the page must not see it.
    await browser.page.locator("#add").hover();
    await browser.page.mouse.down();
    await browser.page.mouse.up();
    await expect.poll(() => session.state().picked).toEqual({ turn: 1, path });
    expect(session.state().picking).toBe(false);
    expect((await session.evaluate("sum.textContent", null)).value.text).toBe("0");
    session.end();
  } finally {
    await browser.close();
  }
});

test("nothing of a debug session is stored", async () => {
  expect(await lab.call("sessions.list", { projectId: lab.projectId })).toEqual([]);
});
