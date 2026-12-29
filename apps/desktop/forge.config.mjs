import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { EXTERNAL } from "./externals.mjs";
import { windowsSigning } from "./windows-sign.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const { version } = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));
const windowsSign = windowsSigning(process.env, process.platform);
const icon = join(here, "assets/pulse"); // the packager adds the extension of the target system

/** Node's lookup: the closest node_modules above `from` that holds the package. */
function locate(name, from) {
  for (let dir = from; dir.startsWith(root); dir = dirname(dir)) {
    const found = join(dir, "node_modules", name);
    if (existsSync(join(found, "package.json"))) return found;
  }
  return null;
}

/** Copies the external packages and their dependency closure, keeping the node_modules layout. */
function copyExternals(buildPath) {
  const seen = new Set();
  const visit = (name, from, optional) => {
    const dir = locate(name, from);
    if (!dir) {
      if (optional) return;
      throw new Error(`packaging: cannot find dependency ${name} of ${from}`);
    }
    if (seen.has(dir)) return;
    seen.add(dir);
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    for (const dependency of Object.keys(manifest.dependencies ?? {})) visit(dependency, dir, false);
    for (const dependency of Object.keys(manifest.optionalDependencies ?? {})) visit(dependency, dir, true);
  };
  for (const name of EXTERNAL) visit(name, root, false);
  for (const dir of seen) cpSync(dir, join(buildPath, relative(root, dir)), { recursive: true });
}

/** Apple silicon runs only signed code. This local signature has no identity, so macOS still warns about the app. */
function signLocally({ platform, outputPaths }) {
  if (platform !== "darwin") return;
  for (const path of outputPaths) {
    execFileSync("codesign", ["--force", "--deep", "--sign", "-", join(path, "PULSE.app")], { stdio: "inherit" });
  }
}

export default {
  // better-sqlite3 ships N-API prebuilds that already match Electron, so nothing is compiled.
  rebuildConfig: { onlyModules: [] },
  packagerConfig: {
    asar: { unpack: "**/*.node" },
    executableName: "pulse",
    icon,
    appBundleId: "io.github.sachingit01.pulse",
    extraResource: ["LICENSE", "NOTICE", "THIRD-PARTY-NOTICES.md"].map((file) => join(root, file)),
    // Vite bundles everything except the externals, which the hook below copies in.
    ignore: (path) => path !== "" && !/^\/(\.vite|package\.json)(\/|$)/.test(path),
    prune: false,
    ...(windowsSign && { windowsSign }),
  },
  hooks: {
    packageAfterCopy: async (_config, buildPath) => copyExternals(buildPath),
    postPackage: async (_config, result) => signLocally(result),
  },
  makers: [
    {
      name: "@electron-forge/maker-squirrel",
      platforms: ["win32"],
      config: {
        name: "pulse_workstation",
        exe: "pulse.exe",
        setupExe: `pulse-workstation_${version}_x64-setup.exe`,
        setupIcon: `${icon}.ico`,
        noMsi: true,
        ...(windowsSign && { windowsSign }),
      },
    },
  ],
  plugins: [
    {
      name: "@electron-forge/plugin-vite",
      config: {
        build: [
          { entry: "src/main/main.ts", config: "vite.main.config.mjs", target: "main" },
          { entry: "src/main/engine.ts", config: "vite.main.config.mjs", target: "main" },
          { entry: "src/preload/preload.ts", config: "vite.preload.config.mjs", target: "preload" },
        ],
        renderer: [{ name: "main_window", config: "vite.renderer.config.mjs" }],
      },
    },
  ],
};
