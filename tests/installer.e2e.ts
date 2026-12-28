// The installer of this operating system: its contents, and the app started from it.
// Linux and macOS unpack into a temporary folder. The tests that really install and remove PULSE, on Windows and
// with apt, run only when PULSE_INSTALL_TEST is set, as in the workflows.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron } from "playwright";
import { afterAll, expect, test } from "vitest";
import desktop from "../apps/desktop/package.json" with { type: "json" };
import { processesUsing, REMOVE } from "./platform.ts";

const dist = join(import.meta.dirname, "../dist");
const installer = (suffix: string) => join(dist, `pulse-workstation_${desktop.version}_${suffix}`);
const dir = mkdtempSync(join(tmpdir(), "pulse-installer-"));
afterAll(() => rmSync(dir, REMOVE));
const run = (command: string, args: string[]) =>
  execFileSync(command, args, { encoding: "utf8", maxBuffer: 2 ** 26, timeout: 100_000 });

async function keepsProject(executablePath: string): Promise<void> {
  const start = async () => {
    const app = await _electron.launch({
      executablePath,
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
}

const linux = test.runIf(process.platform === "linux");
const debian = test.runIf(process.platform === "linux" && process.env.PULSE_INSTALL_TEST);
const macos = test.runIf(process.platform === "darwin");
const windows = test.runIf(process.platform === "win32" && process.env.PULSE_INSTALL_TEST);

linux("deb: contents belong to root and only the sandbox helper is setuid", () => {
  const deb = installer("amd64.deb");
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

linux("deb: the unpacked app starts, stores a project and finds it again", async () => {
  run("dpkg-deb", ["--extract", installer("amd64.deb"), join(dir, "root")]);
  await keepsProject(join(dir, "root/opt/pulse-workstation/pulse"));
});

debian("apt: installs, starts with the browser sandbox, and removes", async () => {
  const app = "/opt/pulse-workstation/pulse";
  expect(existsSync(app)).toBe(false);
  run("sudo", ["apt-get", "install", "-y", installer("amd64.deb")]);
  await keepsProject(app);
  run("sudo", ["apt-get", "remove", "-y", "pulse-workstation"]);
  expect(existsSync(app)).toBe(false);
});

macos("dmg: the copied app has a valid signature and works", async () => {
  const mount = join(dir, "mount");
  run("hdiutil", ["attach", installer(`${process.arch}.dmg`), "-nobrowse", "-readonly", "-mountpoint", mount]);
  try {
    expect(readdirSync(mount)).toEqual(expect.arrayContaining(["Applications", "PULSE.app"]));
    run("ditto", [join(mount, "PULSE.app"), join(dir, "PULSE.app")]);
  } finally {
    run("hdiutil", ["detach", mount, "-force"]);
  }
  run("codesign", ["--verify", "--deep", "--strict", join(dir, "PULSE.app")]);
  for (const name of ["LICENSE", "NOTICE", "THIRD-PARTY-NOTICES.md"]) {
    expect(existsSync(join(dir, "PULSE.app/Contents/Resources", name))).toBe(true);
  }
  await keepsProject(join(dir, "PULSE.app/Contents/MacOS/pulse"));
});

windows("setup: installs with a Start menu entry, works, and uninstalls", async () => {
  const target = join(process.env.LOCALAPPDATA as string, "pulse_workstation");
  const menu = join(process.env.APPDATA as string, "Microsoft/Windows/Start Menu/Programs");
  const shortcuts = () => readdirSync(menu, { recursive: true }).filter((f) => String(f).endsWith("PULSE.lnk"));
  expect(existsSync(target)).toBe(false);
  run(installer("x64-setup.exe"), ["--silent"]);
  const app = join(target, `app-${desktop.version}`);
  await expect.poll(() => existsSync(join(app, "pulse.exe")), { timeout: 60_000 }).toBe(true);
  await expect.poll(() => shortcuts().length, { timeout: 60_000 }).toBe(1);
  for (const name of ["LICENSE", "NOTICE", "THIRD-PARTY-NOTICES.md"]) {
    expect(existsSync(join(app, "resources", name))).toBe(true);
  }
  await keepsProject(join(app, "pulse.exe"));
  // Windows cannot delete files of a program that is still ending.
  await expect.poll(() => processesUsing(target), { timeout: 30_000 }).toEqual([]);
  run(join(target, "Update.exe"), ["--uninstall", "-s"]);
  await expect.poll(() => shortcuts().length, { timeout: 60_000 }).toBe(0);
  await expect.poll(() => existsSync(join(app, "pulse.exe")), { timeout: 60_000 }).toBe(false);
});
