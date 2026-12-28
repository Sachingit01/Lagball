import { describe, expect, test } from "vitest";
import { analyzeBundle, packageName } from "./bundle.ts";
import { covered, executedRanges, union } from "./coverage.ts";
import { isFirstParty } from "./parties.ts";
import { parseSourceMap, splitBySource } from "./source-map.ts";
import { treemap } from "./treemap.ts";

const range = (startOffset: number, endOffset: number, count: number) => ({ startOffset, endOffset, count });

describe("coverage ranges", () => {
  test("union merges overlaps, touching ranges and drops empty ones", () => {
    expect(
      union([
        [5, 8],
        [0, 3],
        [2, 5],
        [9, 9],
      ]),
    ).toEqual([[0, 8]]);
    expect(
      covered([
        [0, 3],
        [5, 8],
      ]),
    ).toBe(6);
  });

  test("the innermost range decides", () => {
    const script = { ranges: [range(0, 100, 1)] };
    const fn = { ranges: [range(20, 60, 3), range(30, 40, 0), range(33, 36, 2)] };
    const never = { ranges: [range(70, 90, 0)] };
    expect(executedRanges([script, fn, never])).toEqual([
      [0, 30],
      [33, 36],
      [40, 70],
      [90, 100],
    ]);
    expect(executedRanges([never, fn, script])).toEqual([
      [0, 30],
      [33, 36],
      [40, 70],
      [90, 100],
    ]);
    expect(executedRanges([])).toEqual([]);
  });
});

describe("source maps", () => {
  // Line 0: column 0 is a.js, column 10 is b.js. Line 1: column 0 is a.js.
  const map = JSON.stringify({ version: 3, sources: ["a.js", "b.js"], mappings: "AAAA,UCAA;ADAA" });
  const text = `${"a".repeat(10)}${"b".repeat(9)}\n${"a".repeat(5)}`;

  test("splits text and used ranges over the original files", () => {
    expect(
      splitBySource(text, parseSourceMap(map), [
        [5, 12],
        [22, 25],
      ]),
    ).toEqual([
      { source: "a.js", units: 15, usedUnits: 8 },
      { source: "b.js", units: 10, usedUnits: 2 },
    ]);
  });

  test.each([
    ["not json", "{"],
    ["wrong version", JSON.stringify({ version: 2, sources: [], mappings: "" })],
    ["bad characters", JSON.stringify({ version: 3, sources: ["a"], mappings: "A!AA" })],
    ["truncated", JSON.stringify({ version: 3, sources: ["a"], mappings: "g" })],
    ["unknown source", JSON.stringify({ version: 3, sources: [], mappings: "AAAA" })],
  ])("refuses %s", (_name, json) => {
    expect(() => parseSourceMap(json)).toThrow();
  });

  test("refuses a map of another file", () => {
    expect(() => splitBySource("short", parseSourceMap(map), [])).toThrow("does not belong");
  });
});

describe("bundles", () => {
  test("reads esbuild, webpack and rollup statistics", () => {
    const esbuild = {
      outputs: { "out/app.js": { bytes: 30, inputs: { "node_modules/@s/p/i.js": { bytesInOutput: 20 } } } },
    };
    const webpack = {
      assets: [{ name: "app.js", size: 30, chunks: [1] }],
      modules: [
        { name: "./src/a.js", size: 5, chunks: [1] },
        { name: "./other.js", size: 9, chunks: [2] },
      ],
    };
    const rollup = [{ type: "chunk", fileName: "app.js", modules: { "/src/a.js": { renderedLength: 7 } } }];
    expect(analyzeBundle(JSON.stringify(esbuild), []).chunks[0]?.modules[0]).toEqual({
      name: "node_modules/@s/p/i.js",
      package: "@s/p",
      bytes: 20,
    });
    expect(analyzeBundle(JSON.stringify(webpack), []).chunks[0]?.modules).toHaveLength(1);
    expect(analyzeBundle(JSON.stringify(rollup), [])).toMatchObject({ format: "rollup", chunks: [{ bytes: 7 }] });
    expect(() => analyzeBundle("{}", [])).toThrow("Expected webpack stats");
    expect(packageName("/x/node_modules/a/node_modules/b/i.js")).toBe("b");
    expect(packageName("/src/a.js")).toBeNull();
  });
});

test("first party is the host itself plus configured domains", () => {
  const page = "https://shop.vercel.app/";
  expect(isFirstParty("https://shop.vercel.app/a.js", page, [])).toBe(true);
  expect(isFirstParty("https://other.vercel.app/a.js", page, [])).toBe(false);
  expect(isFirstParty("https://cdn.shop.test/a.js", page, ["shop.test"])).toBe(true);
  expect(isFirstParty("https://notshop.test/a.js", page, ["shop.test"])).toBe(false);
  expect(isFirstParty("data:image/png;base64,AA", page, [])).toBe(true);
});

test("treemap areas are proportional to size and fill the space", () => {
  const items = [5, 3, 1, 1, 0].map((bytes, i) => ({ name: String(i), bytes }));
  const tiles = treemap(items, 200, 50);
  expect(tiles.map((t) => Math.round(t.width * t.height))).toEqual([5000, 3000, 1000, 1000]);
  expect(treemap([], 200, 50)).toEqual([]);
});
