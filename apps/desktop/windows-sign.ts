// Authenticode signing of the Windows build. The packager and Squirrel call the default export once for each file.
// Any service that works through signtool.exe fits. The settings come from the environment and are never logged.
import { spawnSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";

type Environment = Record<string, string | undefined>;
export type Signature = { status: string; type: string; timestamped: boolean };

const SETTINGS = ["PULSE_SIGNTOOL", "PULSE_SIGN_ARGUMENTS", "PULSE_TIMESTAMP_URL"] as const;
const ATTEMPTS = 3; // timestamp servers and signing services fail now and then
const TIMEOUT_MS = 120_000;

/** The `windowsSign` option for Electron Forge, or nothing for an unsigned local build. */
export function windowsSigning(env: Environment, platform: string): { hookModulePath: string } | undefined {
  if (platform !== "win32") return undefined;
  const missing = SETTINGS.filter((name) => !env[name]);
  if (missing.length === 0) return { hookModulePath: import.meta.filename };
  if (env.PULSE_RELEASE || missing.length < SETTINGS.length) {
    throw new Error(`Windows signing is not set up. Missing: ${missing.join(", ")}`);
  }
  console.warn("UNSIGNED BUILD: no signing settings. Smart App Control blocks it, so do not publish it.");
  return undefined;
}

export function signtoolArguments(env: Environment, file: string): string[] {
  const own = (env.PULSE_SIGN_ARGUMENTS ?? "").match(/"[^"]*"|\S+/g) ?? [];
  const timestamp = ["/fd", "SHA256", "/tr", env.PULSE_TIMESTAMP_URL ?? "", "/td", "SHA256"];
  return ["sign", ...timestamp, ...own.map((part) => part.replaceAll('"', "")), file];
}

/** What Windows says about the signature inside each file, in the same order. */
export function readSignatures(files: string[]): Signature[] {
  const script = `
    $ErrorActionPreference = 'Stop'
    $found = foreach ($file in (ConvertFrom-Json $env:PULSE_FILES)) {
      $s = Get-AuthenticodeSignature -LiteralPath $file
      @{ status = "$($s.Status)"; type = "$($s.SignatureType)"; timestamped = $null -ne $s.TimeStamperCertificate }
    }
    ConvertTo-Json -Compress -InputObject @($found)`;
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    encoding: "utf8",
    timeout: TIMEOUT_MS,
    // Modules of PowerShell 7, when it is the parent, do not load in Windows PowerShell.
    env: { ...process.env, PSModulePath: undefined, PULSE_FILES: JSON.stringify(files) },
  });
  if (result.status !== 0) throw new Error(`Cannot read signatures: ${result.error?.message ?? result.stderr}`);
  const signatures: Signature[] = JSON.parse(result.stdout);
  if (signatures.length !== files.length) throw new Error("Cannot read signatures: the answer is incomplete");
  return signatures;
}

/** A signature in the file itself: Windows also accepts catalogs, but those exist only on some computers. */
export const isValid = ({ status, type }: Signature): boolean => status === "Valid" && type === "Authenticode";

function runSigntool(file: string): string | null {
  const result = spawnSync(process.env.PULSE_SIGNTOOL ?? "", signtoolArguments(process.env, file), {
    encoding: "utf8",
    timeout: TIMEOUT_MS,
  });
  // Only the output of signtool: an error of Node would repeat the arguments, which can hold a password.
  return result.status === 0 ? null : `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() || "signtool did not run";
}

type Tools = { read: typeof readSignatures; run: typeof runSigntool; pauseMs: number };

export async function signFile(file: string, tools: Tools): Promise<void> {
  if (tools.read([file]).every(isValid)) return; // keeps the signatures of other publishers
  let problem: string | null = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    problem = tools.run(file);
    if (problem === null) return;
    if (attempt < ATTEMPTS) await wait(tools.pauseMs * attempt);
  }
  throw new Error(`Cannot sign ${file}: ${problem}`);
}

export default async function sign(file: string): Promise<void> {
  try {
    await signFile(file, { read: readSignatures, run: runSigntool, pauseMs: 5_000 });
  } catch (error) {
    // @electron/windows-sign 1.2.2, which Squirrel's maker uses, drops errors of this function. The exit code stays.
    process.exitCode = 1;
    console.error(error);
    throw error;
  }
}
