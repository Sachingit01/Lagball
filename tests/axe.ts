import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";

const axe = readFileSync(join(import.meta.dirname, "../node_modules/axe-core/axe.min.js"), "utf8");

/** WCAG A and AA violations of the window as it is now. */
export async function violations(page: Page): Promise<string[]> {
  // evaluate() belongs to the test harness; the page's own CSP still forbids injected scripts.
  return (await page.evaluate(
    `${axe}; axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa"],
        resultTypes: ["violations"],
        rules: { "scrollable-region-focusable": { enabled: false } },
      })
      .then((r) => r.violations.map((v) => v.id + ": " + v.nodes[0].target.join(" ") + " x" + v.nodes.length))`,
  )) as string[];
}
