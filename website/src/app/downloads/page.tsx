import Link from "next/link";
import { AccessNotice } from "@/components/access-notice";
import { CopyButton } from "@/components/copy-button";
import { RecommendedBuild } from "@/components/recommended-build";
import { PageHead } from "@/components/text-page";
import { site } from "@/config/site";
import { day, megabytes } from "@/lib/format";
import { pageMetadata } from "@/lib/page-metadata";
import { archName, SYSTEM_NAMES } from "@/lib/platform";
import { getDistribution, type Release } from "@/lib/releases";

export const revalidate = 3600;
export const metadata = pageMetadata(
  "Downloads",
  "Installers of PULSE for Windows, macOS and Ubuntu, with sizes, checksums and earlier versions.",
  "/downloads",
);

const TH = "border-b py-2.5 pr-5 text-left font-medium text-muted-foreground";
const TD = "border-b py-3 pr-5 align-middle";
const NOT_AVAILABLE = [
  ["Linux distributions other than Ubuntu", "Not tested. The Debian package may work on related systems."],
  ["Windows and Linux on ARM", "No build."],
  ["Beta and experimental versions", "None published. They would be listed here and labeled."],
] as const;

function Builds({ release }: { release: Release }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[46rem] text-sm">
        <caption className="sr-only">Files of version {release.version}</caption>
        <thead>
          <tr>
            {["System", "Processor", "File", "Size", "SHA-256"].map((name) => (
              <th key={name} scope="col" className={TH}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {release.builds.map((build) => (
            <tr key={build.fileName}>
              <td className={TD}>{SYSTEM_NAMES[build.system]}</td>
              <td className={TD}>{archName(build)}</td>
              <td className={TD}>
                <a href={build.url} className="link">
                  {build.fileName}
                </a>
              </td>
              <td className={`${TD} whitespace-nowrap tabular-nums`}>{megabytes(build.bytes)}</td>
              <td className={TD}>
                {build.sha256 ? (
                  <span className="flex items-center gap-2">
                    <code className="font-mono text-xs">{build.sha256.slice(0, 16)}...</code>
                    <CopyButton text={build.sha256} label={`Copy the checksum of ${build.fileName}`} />
                  </span>
                ) : (
                  "In SHA256SUMS"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function DownloadsPage() {
  const { releases, latest, isPublic } = await getDistribution();
  const previous = releases.filter((r) => r !== latest);
  return (
    <>
      <PageHead title="Downloads">
        {latest
          ? `Version ${latest.version}, ${latest.channel}, published on ${day(latest.publishedAt)}. Free and open source.`
          : "There is no stable version yet."}
      </PageHead>
      <div className="shell space-y-16 py-14">
        {!isPublic && <AccessNotice />}
        {latest && (
          <section aria-labelledby="latest">
            <h2 id="latest" className="sr-only">
              Latest stable version
            </h2>
            <RecommendedBuild builds={latest.builds} />
            <div className="mt-8">
              <Builds release={latest} />
            </div>
            <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <Link className="link" href={`/changelog#${latest.tag}`}>
                Release notes
              </Link>
              {latest.checksumsUrl && (
                <a className="link" href={latest.checksumsUrl}>
                  SHA256SUMS
                </a>
              )}
              <a className="link" href={latest.url}>
                This release on GitHub
              </a>
            </p>
          </section>
        )}

        <div className="grid gap-14 lg:grid-cols-2">
          <section aria-labelledby="install" className="prose">
            <h2 id="install">Install</h2>
            <ol>
              <li>
                Install <a href={site.links.chrome}>Google Chrome</a>, if you do not have it.
              </li>
              <li>
                <strong>Windows:</strong> open the setup file. At the warning, choose More info, then Run anyway.
              </li>
              <li>
                <strong>macOS:</strong> drag PULSE to Applications and open it. Then allow it under System Settings,
                Privacy &amp; Security, Open Anyway.
              </li>
              <li>
                <strong>Ubuntu:</strong> run <code>sudo apt install ./</code> followed by the file name.
              </li>
            </ol>
            <p>
              Windows and macOS warn because the installers are not signed. The{" "}
              <Link href="/docs/installation">installation guide</Link> has every step, and shows how to check the file.
            </p>
          </section>
          <section aria-labelledby="requirements" className="prose">
            <h2 id="requirements">System requirements</h2>
            <ul>
              <li>Google Chrome, stable version.</li>
              <li>Windows x64, macOS on Apple silicon or Intel, or Ubuntu x64.</li>
              <li>Disk space for recordings. A trace can reach 200 MB, a heap snapshot 256 MB.</li>
            </ul>
            <p>
              Tested on Windows Server 2025, macOS 15 and Ubuntu 24.04.{" "}
              <Link href="/docs/system-requirements">More about the requirements</Link>
            </p>
          </section>
        </div>

        <section aria-labelledby="unavailable">
          <h2 id="unavailable" className="display text-3xl">
            Not available
          </h2>
          <dl className="mt-5 border-t">
            {NOT_AVAILABLE.map(([name, text]) => (
              <div key={name} className="grid gap-x-8 border-b py-3 md:grid-cols-[22rem_1fr]">
                <dt>{name}</dt>
                <dd className="text-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        {previous.length > 0 && (
          <section aria-labelledby="previous">
            <h2 id="previous" className="display text-3xl">
              Other versions
            </h2>
            {previous.map((release) => (
              <details key={release.tag} className="mt-5 border-t">
                <summary className="py-4">
                  {release.version}, {release.channel}, {day(release.publishedAt)}
                </summary>
                <Builds release={release} />
              </details>
            ))}
          </section>
        )}
      </div>
    </>
  );
}
