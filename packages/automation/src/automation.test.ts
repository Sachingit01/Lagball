import { randomUUIDv7 } from "node:crypto";
import { ScenarioFields } from "@lagball/contracts";
import { expect, test } from "vitest";
import { maskJson, maskSecrets } from "./secrets.ts";

const secrets = new Map([["PASSWORD", 'p&ss "1234"']]);

test("secrets are masked in every spelling, and numbers survive", () => {
  const text = [...secrets.values()].flatMap((v) => [
    v,
    encodeURIComponent(v),
    encodeURIComponent(v).replaceAll("%20", "+"),
  ]);
  expect(maskSecrets(text.join("|"), secrets)).toBe(Array(3).fill("[secret PASSWORD]").join("|"));
  const pin = new Map([["PIN", "1234"]]);
  expect(maskJson({ t: 1_234_567, url: "/?pin=1234" }, pin)).toEqual({ t: 1_234_567, url: "/?pin=[secret PIN]" });
});

test("invalid scenarios are refused with the reason", () => {
  const step = (action: string, rest = {}) => ({ id: randomUUIDv7(), action, ...rest });
  const go = step("navigate", { path: "/" });
  const field = { locators: [{ by: "css", value: "#a" }] };
  const issue = (steps: unknown[], more = {}) => {
    const result = ScenarioFields.safeParse({ formatVersion: 1, name: "s", steps, ...more });
    return result.success ? null : result.error.issues[0]?.message;
  };
  expect(issue([go])).toBeNull();
  expect(issue([step("scroll", { y: 1 })])).toContain("must be a navigate step");
  expect(issue([go, step("fill", field)])).toContain("either a value or a secret");
  expect(issue([go, step("fill", { ...field, value: "a", secret: "A" })])).toContain("either a value or a secret");
  expect(issue([go, step("start-measure", { name: "m" })])).toContain("never stopped");
  expect(issue([go, step("stop-measure", { name: "m" })])).toContain("not started");
  expect(issue([go, go])).toContain("unique");
  expect(issue([go, step("evaluate", { script: "alert(1)" })])).not.toBeNull();
  expect(issue([go], { formatVersion: 2 })).not.toBeNull();
});
