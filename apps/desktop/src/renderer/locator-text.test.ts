import { expect, test } from "vitest";
import { formatLocators, parseLocators } from "./locator-text.ts";

test("locators survive editing as text", () => {
  const text = "role=button :: Save all\ncss=a[href='/x=1'] :: b\nlabel=User name";
  const { locators, error } = parseLocators(`${text}\n\n`);
  expect(error).toBeNull();
  expect(locators[0]).toEqual({ by: "role", value: "button", name: "Save all" });
  expect(locators[1]).toEqual({ by: "css", value: "a[href='/x=1'] :: b" });
  expect(formatLocators(locators)).toBe(text);
  expect(parseLocators("#save").error).toContain("Not a locator");
  expect(parseLocators(" ").error).toContain("At least one");
});
