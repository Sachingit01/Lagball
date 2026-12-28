import Link from "next/link";
import { AppShot } from "@/components/app-shot";
import { PageHead } from "@/components/text-page";
import { Button } from "@/components/ui/button";
import { docHref } from "@/config/docs";
import { FEATURE_GROUPS } from "@/content/features";
import { pageMetadata } from "@/lib/page-metadata";

const INTRO =
  "Everything PULSE does, in the order you need it: capture a page, diagnose it, look closely, and verify the change.";
export const metadata = pageMetadata("Features", INTRO, "/features");

export default function FeaturesPage() {
  return (
    <>
      <PageHead title="Features">{INTRO}</PageHead>
      {FEATURE_GROUPS.map((group, index) => (
        <section key={group.id} id={group.id} aria-labelledby={`${group.id}-title`} className="border-b py-16 md:py-24">
          <div className="shell">
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
              <h2 id={`${group.id}-title`} className="display text-4xl md:text-5xl">
                {group.title}
              </h2>
              <p className="text-lg text-muted-foreground">{group.intro}</p>
            </div>
            <AppShot
              name={group.shot}
              alt={group.alt}
              priority={index === 0}
              sizes="(min-width: 82rem) 76rem, 100vw"
              className="mt-10"
            />
            <dl className="mt-10 grid gap-x-12 md:grid-cols-2">
              {group.features.map((feature) => (
                <div key={feature.title} className="border-t py-6">
                  <dt className="text-lg font-semibold">
                    <Link href={docHref(feature.doc)} className="link">
                      {feature.title}
                    </Link>
                  </dt>
                  <dd className="mt-2 max-w-prose leading-relaxed text-muted-foreground">{feature.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      ))}
      <div className="shell py-16">
        <p className="max-w-2xl text-lg text-muted-foreground">
          The screenshots show recordings of test pages in the redesigned interface, which is not in the download yet.
        </p>
        <Button size="lg" asChild className="mt-6">
          <Link href="/downloads">Download PULSE</Link>
        </Button>
      </div>
    </>
  );
}
