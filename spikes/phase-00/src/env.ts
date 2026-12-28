import { readFileSync } from "node:fs";
import { cpus, release, totalmem } from "node:os";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const version = (name: string): string => JSON.parse(readFileSync(require.resolve(`../node_modules/${name}/package.json`), "utf8")).version;

export function environment(browserVersion: string, headless: boolean) {
  return {
    cpu: cpus()[0]?.model,
    logicalCores: cpus().length,
    memoryGiB: Math.round(totalmem() / 2 ** 30),
    kernel: release(),
    node: process.version,
    browser: `Google Chrome ${browserVersion}`,
    headless,
    packages: Object.fromEntries(["playwright", "lighthouse", "puppeteer-core", "web-vitals", "better-sqlite3", "@paulirish/trace_engine"].map((n) => [n, version(n)])),
  };
}
