// The Windows installer (Squirrel) starts the app with one of these flags and expects it to finish at once.
import { spawnSync } from "node:child_process";
import { basename, join } from "node:path";

const SHORTCUT: Record<string, string> = {
  "--squirrel-install": "--createShortcut",
  "--squirrel-updated": "--createShortcut",
  "--squirrel-uninstall": "--removeShortcut",
};

/** The Update.exe call an installer flag asks for. Null means a normal start, and no arguments mean nothing to do. */
export function setupCommand(flag: string | undefined, executable: string): string[] | null {
  if (flag === "--squirrel-obsolete") return [];
  const action = flag && Object.hasOwn(SHORTCUT, flag) ? SHORTCUT[flag] : undefined;
  return action ? [`${action}=${executable}`] : null;
}

export function runSetupEvent(): void {
  if (process.platform !== "win32") return;
  const command = setupCommand(process.argv[1], basename(process.execPath));
  if (!command) return;
  // Update.exe is one level above the versioned folder of the app.
  const updater = join(process.execPath, "../../Update.exe");
  const result = command.length ? spawnSync(updater, command, { timeout: 30_000 }) : null;
  process.exit(result && (result.error || result.status !== 0) ? 1 : 0);
}
