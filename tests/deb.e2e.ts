// The Debian package: ownership, modes, checksum, and the app started from the unpacked package. Needs `pnpm deb`.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron } from "playwright";
import { afterAll, expect, test } from "vitest";
import desktop from "../apps/desktop/package.json" with { type: "json" };

const dist = join(import.meta.dirname, "../dist");
const deb = join(dist, `pulse-workstation_${desktop.version}_amd64.deb`);
const dir = mkdtempSync(join(tmpdir(), "pulse-deb-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const run = (command: string, args: string[]) => execFileSync(command, args, { encoding: "utf8", maxBuffer: 2 ** 26 });

test("contents belong to root and only the sandbox helper is setuid", () => {
  const sum = createHash("sha256").update(readFileSync(deb)).digest("hex");
  expect(readFileSync(join(dist, "SHA256SUMS"), "utf8")).toContain(sum);
  const files = run("dpkg-deb", ["--contents", deb]).trim().split("\n");
  expect(files.filter((f) => !f.includes(" root/root "))).toEqual([]);
  for (const name of ["LICENSE", "NOTICE", "THIRD-PARTY-NOTICES.md", "copyright"]) {
    expect(files.some((f) => f.endsWith(` ./usr/share/doc/pulse-workstation/${name}`))).toBe(true);
  }
  expect(files.filter((f) => /^-..s|^-.....s/.test(f)).map((f) => f.split(" ").at(-1))).toEqual([
    "./opt/pulse-workstation/chrome-sandbox",
  ]);
  expect(files.filter((f) => /^[-d].{7}w/.test(f))).toEqual([]);
});

test("the unpacked app starts, stores a project and finds it again", async () => {
  run("dpkg-deb", ["--extract", deb, join(dir, "root")]);
  const start = async () => {
    const app = await _electron.launch({
      executablePath: join(dir, "root/opt/pulse-workstation/pulse"),
      env: { ...process.env, PULSE_DATA_DIR: join(dir, "data") } as Record<string, string>,
      chromiumSandbox: true,
    });
    return { app, projects: (await app.firstWindow()).locator('section[aria-label="Projects"]') };
  };
  const first = await start();
  await first.projects.getByLabel("Project name").fill("From the package");
  await first.projects.getByRole("button", { name: "Create project" }).click();
  await first.projects.getByRole("cell", { name: "From the package", exact: true }).waitFor();
  await first.app.close();
  const second = await start();
  await second.projects.getByRole("cell", { name: "From the package", exact: true }).waitFor();
  await second.app.close();
});
