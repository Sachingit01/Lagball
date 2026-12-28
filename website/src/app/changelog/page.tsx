import Link from "next/link";
import { PageHead } from "@/components/text-page";
import { site } from "@/config/site";
import { day } from "@/lib/format";
import { renderMarkdown } from "@/lib/mdx";
import { pageMetadata } from "@/lib/page-metadata";
import { getDistribution } from "@/lib/releases";

export const revalidate = 3600;
const INTRO = "What changed in each published version. The notes come from the releases on GitHub.";
export const metadata = pageMetadata("Changelog", INTRO, "/changelog");

export default async function ChangelogPage() {
  const { releases } = await getDistribution();
  const entries = await Promise.all(
    releases.map(async (release) => ({ release, notes: await renderMarkdown(release.notes, "md") })),
  );
  return (
    <>
      <PageHead title="Changelog">{INTRO}</PageHead>
      <div className="shell">
        {entries.map(({ release, notes }) => (
          <article
            key={release.tag}
            id={release.tag}
            aria-labelledby={`${release.tag}-title`}
            className="grid gap-x-12 gap-y-6 border-b py-14 lg:grid-cols-[15rem_minmax(0,1fr)]"
          >
            <header className="lg:sticky lg:top-24 lg:self-start">
              <h2 id={`${release.tag}-title`} className="display text-4xl">
                {release.version}
              </h2>
              <p className="mt-2 text-muted-foreground">
                <time dateTime={release.publishedAt}>{day(release.publishedAt)}</time>, {release.channel}
              </p>
              <p className="mt-3 flex gap-5 text-sm">
                <Link href="/downloads" className="link">
                  Download
                </Link>
                <a href={release.url} className="link">
                  On GitHub
                </a>
              </p>
            </header>
            <div className="prose min-w-0">{notes}</div>
          </article>
        ))}
        <p className="py-10 text-muted-foreground">
          What comes next is on the{" "}
          <Link href="/roadmap" className="link">
            roadmap
          </Link>
          . All releases are on{" "}
          <a href={site.links.releases} className="link">
            GitHub
          </a>
          .
        </p>
      </div>
    </>
  );
}
