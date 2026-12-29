import { expect, test } from "vitest";
import { generatedPosition, originalPosition, readSourceMap } from "./source-map.ts";

// Generated line 1 maps to a.ts line 0, and line 2 to a.ts line 2. The end of line 2 belongs to no file.
const map = readSourceMap(
  JSON.stringify({ version: 3, sources: ["a.ts", "b.ts"], sourcesContent: ["first"], mappings: ";AAAA;AAEA,I" }),
);

test("files carry their text only when the map contains it", () => {
  expect([...map.files]).toEqual([
    ["a.ts", "first"],
    ["b.ts", null],
  ]);
});

test("a line without code moves to the next line that has some", () => {
  expect(generatedPosition(map, "a.ts", 0)).toEqual({ line: 1, column: 0, original: 0 });
  expect(generatedPosition(map, "a.ts", 1)).toEqual({ line: 2, column: 0, original: 2 });
  expect(() => generatedPosition(map, "a.ts", 3)).toThrow("No code was generated");
  expect(() => generatedPosition(map, "b.ts", 0)).toThrow("No code was generated");
});

test("a generated position maps back, unless nothing covers it", () => {
  expect(originalPosition(map, { line: 2, column: 3 })).toEqual({ file: "a.ts", line: 2 });
  expect(originalPosition(map, { line: 2, column: 4 })).toBeNull();
  expect(originalPosition(map, { line: 0, column: 0 })).toBeNull();
  expect(originalPosition(map, { line: 3, column: 0 })).toBeNull();
});
