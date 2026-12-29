// Saves the published releases, for builds where the GitHub API cannot be read (the repository is private or
// the rate limit is reached). Needs the GitHub command line tool, signed in. Run it after each release.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const repository = process.argv[2] ?? "Sachingit01/Lagball";
const releases = JSON.parse(execFileSync("gh", ["api", `repos/${repository}/releases`], { encoding: "utf8" }));
const kept = releases
  .filter((r) => !r.draft)
  .map(({ tag_name, name, body, html_url, prerelease, published_at, assets }) => ({
    tag_name,
    name,
    body,
    html_url,
    prerelease,
    published_at,
    assets: assets.map(({ name, size, digest, browser_download_url }) => ({
      name,
      size,
      digest,
      browser_download_url,
    })),
  }));
writeFileSync(new URL("../src/content/releases.json", import.meta.url), `${JSON.stringify(kept, null, 2)}\n`);
console.log(`${kept.length} releases saved`);
