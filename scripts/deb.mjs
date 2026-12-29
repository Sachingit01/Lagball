// Builds dist/lagball_<version>_amd64.deb from the packaged app. Run `pnpm package` first.
// dpkg-deb sets root ownership itself, so neither root nor fakeroot is needed.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const NAME = "lagball";
const root = join(import.meta.dirname, "..");
const app = join(root, "apps/desktop/out/Lagball-linux-x64");
if (!existsSync(join(app, "lagball"))) throw new Error("No packaged app. Run: pnpm package");
const { version, description } = JSON.parse(readFileSync(join(root, "apps/desktop/package.json"), "utf8"));

const DEPENDS = [
  "libasound2t64 | libasound2",
  "libatk-bridge2.0-0t64 | libatk-bridge2.0-0",
  "libatspi2.0-0t64 | libatspi2.0-0",
  "libcups2t64 | libcups2",
  "libdrm2",
  "libgbm1",
  "libgtk-3-0t64 | libgtk-3-0",
  "libnss3",
  "libudev1",
  "libxkbcommon0",
  "xdg-utils",
];

const staging = mkdtempSync(join(tmpdir(), "lagball-deb-"));
try {
  const put = (path, text) => {
    mkdirSync(join(staging, path, ".."), { recursive: true });
    writeFileSync(join(staging, path), text);
  };
  cpSync(app, join(staging, "opt", NAME), { recursive: true });
  mkdirSync(join(staging, "usr/bin"), { recursive: true });
  symlinkSync(`/opt/${NAME}/lagball`, join(staging, "usr/bin", NAME));
  put(
    `usr/share/applications/${NAME}.desktop`,
    `[Desktop Entry]
Type=Application
Name=Lagball
Comment=${description}
Exec=/opt/${NAME}/lagball
Icon=${NAME}
Categories=Development;WebDevelopment;
Terminal=false
`,
  );
  put(`usr/share/icons/hicolor/scalable/apps/${NAME}.svg`, readFileSync(join(root, "apps/desktop/assets/lagball.svg")));
  for (const file of ["LICENSE", "NOTICE", "THIRD-PARTY-NOTICES.md"]) {
    put(`usr/share/doc/${NAME}/${file}`, readFileSync(join(root, file)));
  }
  put(
    `usr/share/doc/${NAME}/copyright`,
    `${readFileSync(join(root, "NOTICE"), "utf8")}License: Apache-2.0. The full text is in LICENSE here.\nThird-party software: see THIRD-PARTY-NOTICES.md here, and LICENSE and LICENSES.chromium.html in the program folder.\n`,
  );
  const kib = execFileSync("du", ["-sk", staging], { encoding: "utf8" }).split("\t")[0];
  put(
    "DEBIAN/control",
    `Package: ${NAME}
Version: ${version}
Architecture: amd64
Replaces: pulse-workstation
Conflicts: pulse-workstation
Maintainer: Lagball authors <noreply@invalid>
Installed-Size: ${kib}
Section: web
Priority: optional
Depends: ${DEPENDS.join(", ")}
Recommends: google-chrome-stable
Description: ${description}
 Records and compares web performance on this computer. Needs Google Chrome.
`,
  );
  execFileSync("chmod", ["-R", "u=rwX,go=rX", staging]);
  // Electron's documented fallback where unprivileged user namespaces are restricted, as on Ubuntu.
  chmodSync(join(staging, "opt", NAME, "chrome-sandbox"), 0o4755);

  const out = join(root, "dist");
  mkdirSync(out, { recursive: true });
  const file = join(out, `${NAME}_${version}_amd64.deb`);
  execFileSync("dpkg-deb", ["--root-owner-group", "--build", staging, file], { stdio: "inherit" });
  const sum = createHash("sha256").update(readFileSync(file)).digest("hex");
  writeFileSync(join(out, "SHA256SUMS"), `${sum}  ${basename(file)}\n`);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
