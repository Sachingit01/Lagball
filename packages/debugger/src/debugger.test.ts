import { expect, test } from "vitest";
import { markOverridden, type RawRule, ruleText } from "./styles.ts";
import { formatLog } from "./values.ts";

const range = {};
const rule = (properties: RawRule["properties"], inheritedFrom: string | null = null): RawRule => ({
  selector: "",
  context: [],
  source: "",
  inheritedFrom,
  range: null,
  properties,
});
const outcome = (rules: RawRule[]) =>
  markOverridden(rules).map((r) => r.declarations.map((d) => `${d.name}:${d.value}${d.overridden ? " lost" : ""}`));

test("the stronger rule wins, and important declarations win over it", () => {
  const strong = rule([{ name: "color", value: "red", range }]);
  const weak = rule([
    { name: "color", value: "blue !important", important: true, range },
    { name: "top", value: "1px", range },
  ]);
  expect(outcome([strong, weak])).toEqual([["color:red lost"], ["color:blue", "top:1px"]]);
});

test("within a rule the last one wins, and disabled or invalid ones never do", () => {
  const properties = [
    { name: "top", value: "1px", range },
    { name: "top", value: "2px", range },
    { name: "top", value: "3px", range, disabled: true },
    { name: "top", value: "nonsense", range, parsedOk: false },
  ];
  expect(outcome([rule(properties)])).toEqual([["top:1px lost", "top:2px", "top:3px", "top:nonsense"]]);
});

test("a shorthand is lost only when all its parts are, and derived longhands are left out", () => {
  const longhandProperties = [{ name: "margin-top" }, { name: "margin-left" }];
  const shorthand = rule([
    { name: "margin", value: "0", range, longhandProperties },
    { name: "margin-top", value: "0" },
  ]);
  const top = rule([{ name: "margin-top", value: "1px", range }]);
  const left = rule([{ name: "margin-left", value: "1px", range }]);
  expect(outcome([top, shorthand])).toEqual([["margin-top:1px"], ["margin:0"]]);
  expect(outcome([top, left, shorthand]).at(-1)).toEqual(["margin:0 lost"]);
});

test("ancestors contribute inherited properties only", () => {
  const parent = rule(
    [
      { name: "color", value: "red", range },
      { name: "padding", value: "1px", range },
      { name: "--gap", value: "2px", range },
    ],
    "the parent",
  );
  expect(outcome([parent])).toEqual([["color:red", "--gap:2px"]]);
});

test("a rule is written back with disabled declarations as comments", () => {
  expect(
    ruleText([
      { name: "color", value: "red", important: true, enabled: true },
      { name: "top", value: "0", important: false, enabled: false },
    ]),
  ).toBe("color: red !important; /* top: 0; */");
});

test("format directives take their values, and spare ones stay", () => {
  const text = (value: string) => ({ type: "string", value });
  const shown = (...args: Parameters<typeof formatLog>[0]) => formatLog(args).map((v) => v.text);
  expect(shown(text("%c100%% of %s"), text("color: red"), text("it"), text("rest"))).toEqual(["100% of it", "rest"]);
  expect(shown(text("%s and %s"), text("one"))).toEqual(["one and %s"]);
  expect(shown({ type: "number", value: 5 }, { type: "undefined" })).toEqual(["5", "undefined"]);
});
