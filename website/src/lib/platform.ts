import type { Build, System } from "./releases.ts";

export const SYSTEM_NAMES: Record<System, string> = { windows: "Windows", macos: "macOS", linux: "Ubuntu" };
export const archName = (build: Pick<Build, "system" | "arch">) =>
  build.system === "macos" ? (build.arch === "arm64" ? "Apple silicon" : "Intel") : build.arch;

/** Null for phones, tablets and systems without a build. iPads call themselves Macintosh, but have a touch screen. */
export function detectSystem(userAgent: string, maxTouchPoints: number): System | null {
  if (/Android|iPhone|iPad|CrOS/.test(userAgent)) return null;
  if (userAgent.includes("Windows")) return "windows";
  if (userAgent.includes("Macintosh")) return maxTouchPoints > 1 ? null : "macos";
  return userAgent.includes("Linux") ? "linux" : null;
}

/** Empty if nothing fits. Several builds if the browser does not say which processor a Mac has. */
export function recommend<T extends Pick<Build, "system" | "arch">>(
  builds: readonly T[],
  system: System | null,
  arch: string | null,
): T[] {
  const candidates = builds.filter((b) => b.system === system);
  if (!arch) return candidates;
  return candidates.filter((b) => b.arch === (arch === "arm" ? "arm64" : "x64"));
}
