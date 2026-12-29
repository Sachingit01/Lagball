// One locator per line, so candidates can be edited as text: "role=button :: Save", "css=#save".
import { Locator } from "@lagball/contracts";

export const formatLocators = (list: readonly Locator[]) =>
  list.map((l) => `${l.by}=${l.value}${l.name ? ` :: ${l.name}` : ""}`).join("\n");

/** Returns the message of the first line that is not a locator. */
export function parseLocators(text: string): { locators: Locator[]; error: string | null } {
  const locators: Locator[] = [];
  for (const line of text.split("\n").filter((l) => l.trim())) {
    const [, by, rest = ""] = /^\s*(\w+)=(.*)$/.exec(line) ?? [];
    const [value = "", name] = by === "role" ? rest.split(" :: ") : [rest];
    const parsed = Locator.safeParse({ by, value: value.trim(), ...(name ? { name: name.trim() } : {}) });
    if (!parsed.success) {
      return {
        locators,
        error: `Not a locator: "${line}". Use role=button :: Name, label=, testid=, placeholder=, text= or css=`,
      };
    }
    locators.push(parsed.data);
  }
  return { locators, error: locators.length ? null : "At least one locator is needed" };
}
