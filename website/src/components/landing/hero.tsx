import Link from "next/link";
import { AppShot } from "@/components/app-shot";
import { GitHubMark } from "@/components/logo";
import { RecommendedNote } from "@/components/recommended-note";
import { Button } from "@/components/ui/button";
import { site } from "@/config/site";
import type { Release } from "@/lib/releases";
import { MillisecondField } from "./millisecond-field";

export function CallToAction({ latest }: { latest: Release | null }) {
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" asChild>
          <Link href="/downloads">Download Lagball</Link>
        </Button>
        <Button size="lg" variant="outline" asChild>
          <Link href="/docs">Explore Documentation</Link>
        </Button>
        <Button size="lg" variant="ghost" asChild>
          <a href={site.links.github}>
            <GitHubMark />
            View on GitHub
          </a>
        </Button>
      </div>
      {latest && (
        <div className="mt-4">
          <RecommendedNote builds={latest.builds} version={latest.version} />
        </div>
      )}
    </div>
  );
}

export function Hero({ latest }: { latest: Release | null }) {
  return (
    <section aria-labelledby="hero-title">
      <div className="shell pt-12 pb-10 md:pt-16 md:pb-12">
        <p className="text-base text-primary">{site.tagline}</p>
        <h1 id="hero-title" className="display reveal mt-4 max-w-[15ch] pb-2 text-[clamp(3.1rem,8.6vw,7.6rem)]">
          Understand every millisecond.
        </h1>
        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,36rem)_auto] lg:items-end lg:justify-between">
          <p className="text-lg leading-relaxed text-muted-foreground md:text-xl">{site.description}</p>
          <CallToAction latest={latest} />
        </div>
      </div>
      <MillisecondField />
      <div className="shell pt-10">
        <AppShot
          name="overview"
          priority
          sizes="(min-width: 82rem) 76rem, 100vw"
          alt="The overview in Lagball: web vitals of a recording, what to fix first, and what was loaded"
          className="shadow-[0_30px_80px_-40px_rgb(0_0_0/0.6)]"
        />
        <p className="mt-3 text-sm text-muted-foreground">
          Lagball with a recording of a test page. Version 0.3.0 is not published yet. The newest download is 0.2.0,
          named PULSE.
        </p>
      </div>
    </section>
  );
}
