// Builds dist/lagball_<version>_<arch>.dmg from the packaged app, on macOS. Run `pnpm package` first.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const app = join(root, `apps/desktop/out/Lagball-darwin-${process.arch}/Lagball.app`);
if (!existsSync(app)) throw new Error("No packaged app. Run on macOS: pnpm package");
const { version } = JSON.parse(readFileSync(join(root, "apps/desktop/package.json"), "utf8"));

const staging = mkdtempSync(join(tmpdir(), "lagball-dmg-"));
try {
  // ditto keeps the links and attributes that the signature covers.
  execFileSync("ditto", [app, join(staging, "Lagball.app")]);
  symlinkSync("/Applications", join(staging, "Applications"));
  const out = join(root, "dist");
  mkdirSync(out, { recursive: true });
  const file = join(out, `lagball_${version}_${process.arch}.dmg`);
  const options = ["-volname", "Lagball", "-srcfolder", staging, "-format", "UDZO", "-ov"];
  execFileSync("hdiutil", ["create", ...options, file], { stdio: "inherit" });
} finally {
  rmSync(staging, { recursive: true, force: true });
}
