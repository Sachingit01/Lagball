import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { allDocs, docHref } from "../src/config/docs.ts";
import snapshot from "../src/content/releases.json" with { type: "json" };
import { headingsOf, sectionsOf } from "../src/lib/markdown.ts";
import { describe as inWords, kindOf, type PageLoad, toLanes } from "../src/lib/page-load.ts";
import { detectSystem, recommend } from "../src/lib/platform.ts";
import { channelOf, parseBuild, parseReleases } from "../src/lib/releases.ts";
import { search } from "../src/lib/search.ts";

const DOCS = new URL("../src/content/docs/", import.meta.url);

test("every documentation page has a file, and every file a page", () => {
  const files = readdirSync(DOCS).map((name) => name.replace(/\.mdx$/, ""));
  assert.deepEqual(files.sort(), allDocs.map((doc) => doc.slug).sort());
});

test("links between documentation pages lead to existing pages and headings", () => {
  const ids = new Map(
    allDocs.map((doc) => {
      const text = readFileSync(new URL(`${doc.slug}.mdx`, DOCS), "utf8");
      return [docHref(doc.slug), { text, ids: headingsOf(text).map((h) => h.id) }];
    }),
  );
  for (const [page, { text }] of ids)
    for (const [, href = ""] of text.matchAll(/\]\((\/docs[^)]*)\)/g)) {
      const [path = "", id] = href.split("#");
      const target = ids.get(path);
      assert.ok(target, `${page} links to ${href}`);
      if (id) assert.ok(target.ids.includes(id), `${page} links to ${href}, which has no such heading`);
    }
});

test("file names in the documentation belong to the current version of the app", () => {
  const { version } = JSON.parse(readFileSync(new URL("../../apps/desktop/package.json", import.meta.url), "utf8"));
  const texts = [new URL("../../README.md", import.meta.url), ...allDocs.map((d) => new URL(`${d.slug}.mdx`, DOCS))];
  for (const url of texts)
    for (const [name, found] of readFileSync(url, "utf8").matchAll(/pulse-workstation_(\d+\.\d+\.\d+)_/g))
      assert.equal(found, version, `${url.pathname} names ${name}`);
});

test("reads installers, checksums and channels from GitHub releases", () => {
  const releases = parseReleases(snapshot);
  assert.equal(`v${releases[0]?.version}`, snapshot[0]?.tag_name);
  assert.deepEqual(releases[0]?.builds.map((b) => `${b.system} ${b.arch}`).sort(), [
    "linux x64",
    "macos arm64",
    "macos x64",
    "windows x64",
  ]);
  assert.ok(releases[0]?.builds.every((b) => /^[0-9a-f]{64}$/.test(b.sha256 ?? "")));
  assert.equal(parseBuild({ name: "SHA256SUMS", size: 1, browser_download_url: "" }), null);
  assert.equal(channelOf("v1.0.0", false), "stable");
  assert.equal(channelOf("v1.0.0-beta.1", true), "beta");
  assert.equal(channelOf("v1.0.0-nightly", true), "experimental");
  assert.equal(channelOf("v1.0.0", true), "experimental");
});

test("drafts are never shown", () => {
  const draft = {
    tag_name: "v9",
    body: null,
    html_url: "",
    prerelease: false,
    draft: true,
    published_at: "2026-01-01",
    assets: [],
  };
  assert.deepEqual(parseReleases([draft, { ...draft, draft: false, published_at: null }]), []);
});

test("recommends the build that fits", () => {
  const builds = parseReleases(snapshot)[0]?.builds ?? [];
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
  assert.equal(detectSystem("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 0), "windows");
  assert.equal(detectSystem(mac, 0), "macos");
  assert.equal(detectSystem(mac, 5), null, "an iPad");
  assert.equal(detectSystem("Mozilla/5.0 (Linux; Android 16)", 5), null);
  assert.equal(detectSystem("Mozilla/5.0 (X11; Linux x86_64)", 0), "linux");
  assert.deepEqual(
    recommend(builds, "macos", "arm").map((b) => b.arch),
    ["arm64"],
  );
  assert.equal(recommend(builds, "macos", null).length, 2);
  assert.deepEqual(recommend(builds, "windows", "arm"), [], "there is no build for Windows on ARM");
  assert.deepEqual(recommend(builds, null, null), []);
});

test("splits Markdown at headings, but not inside code", () => {
  const text = "Intro\n\n## One `x`\n\nA [link](/a)\n\n```bash\n## not a heading\n```\n\n### Two\n\n## One `x`\n";
  assert.deepEqual(
    headingsOf(text).map((h) => [h.id, h.level]),
    [
      ["one-x", 2],
      ["two", 3],
      ["one-x-1", 2],
    ],
  );
  assert.equal(sectionsOf(text)[1]?.text, "A link not a heading", "code can be searched");
});

test("keeps numbers in headings, as the ids on the page do", () => {
  assert.equal(headingsOf("## 1. Create a project")[0]?.id, "1-create-a-project");
});

test("search needs every word and prefers titles", () => {
  const entry = { href: "", section: "", heading: "", page: "", text: "" };
  const entries = [
    { ...entry, href: "/text", page: "Network", text: "about memory" },
    { ...entry, href: "/title", page: "Memory analysis", text: "heap" },
  ];
  assert.deepEqual(
    search(entries, "memory").map((e) => e.href),
    ["/title", "/text"],
  );
  assert.deepEqual(
    search(entries, "memory heap").map((e) => e.href),
    ["/title"],
  );
  assert.deepEqual(search(entries, "  "), []);
});

test("puts requests that overlap into different lanes", () => {
  const span = (start: number, end: number) => ({ kind: "script", start, end }) as const;
  assert.deepEqual(
    toLanes([span(5, 10), span(0, 6), span(7, 9)], 2).map((s) => s.lane),
    [0, 1, 0],
  );
  assert.equal(toLanes([span(0, 9), span(1, 9), span(2, 9)], 2).length, 2);
  assert.equal(kindOf("https://a/x.js?v=1", "link"), "script");
  assert.equal(kindOf("https://a/_next/image?url=x", "img"), "image");
});

test("says in words what was loading", () => {
  const load: PageLoad = {
    total: 100,
    firstPaint: 50,
    spans: [
      { kind: "script", start: 10, end: 20 },
      { kind: "script", start: 10, end: 60 },
    ],
  };
  assert.equal(inWords(load, 15), "Nothing on the screen yet. Loading 2 scripts.");
  assert.equal(inWords(load, 55), "Content is visible. Loading 1 script.");
  assert.equal(inWords(load, 90), "Content is visible. The network is quiet.");
});
