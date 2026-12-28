import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TableOfContents } from "@/components/docs/toc";
import { JsonLd } from "@/components/json-ld";
import { allDocs, docHref, INTRODUCTION } from "@/config/docs";
import { site } from "@/config/site";
import { readDoc } from "@/lib/docs";
import { headingsOf } from "@/lib/markdown";
import { renderMarkdown } from "@/lib/mdx";
import { pageMetadata } from "@/lib/page-metadata";

type Props = { params: Promise<{ slug?: string[] }> };

export const dynamicParams = false;
export const generateStaticParams = () => allDocs.map((doc) => ({ slug: doc.slug === INTRODUCTION ? [] : [doc.slug] }));

async function find({ params }: Props) {
  const { slug = [INTRODUCTION] } = await params;
  const at = allDocs.findIndex((doc) => doc.slug === slug.join("/"));
  const doc = allDocs[at];
  if (!doc) notFound();
  return { doc, previous: allDocs[at - 1], next: allDocs[at + 1] };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { doc } = await find(props);
  return pageMetadata(doc.title, doc.description, docHref(doc.slug));
}

export default async function DocPage(props: Props) {
  const { doc, previous, next } = await find(props);
  const source = await readDoc(doc.slug);
  const crumbs = [
    { name: "Documentation", item: `${site.url}/docs` },
    { name: doc.title, item: `${site.url}${docHref(doc.slug)}` },
  ];
  return (
    <div className="min-w-0 py-8 xl:grid xl:grid-cols-[minmax(0,1fr)_13rem] xl:gap-12">
      <article className="min-w-0">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <li>
              <Link href="/docs" className="hover:text-foreground">
                Documentation
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>{doc.section}</li>
          </ol>
        </nav>
        <h1 className="display mt-4 text-4xl">{doc.title}</h1>
        <p className="mt-3 max-w-[44rem] text-lg text-muted-foreground">{doc.description}</p>
        <div className="prose mt-9">{await renderMarkdown(source)}</div>
        <nav
          aria-label="Previous and next page"
          className="mt-14 flex max-w-[44rem] justify-between gap-4 border-t pt-5"
        >
          {previous ? (
            <Link href={docHref(previous.slug)} className="group inline-flex items-center gap-2 py-2">
              <ArrowLeftIcon aria-hidden="true" className="size-4 text-muted-foreground" />
              <span>
                <span className="sr-only">Previous: </span>
                {previous.title}
              </span>
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={docHref(next.slug)} className="inline-flex items-center gap-2 py-2 text-right">
              <span>
                <span className="sr-only">Next: </span>
                {next.title}
              </span>
              <ArrowRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
            </Link>
          )}
        </nav>
        <p className="mt-6 text-sm text-muted-foreground">
          <a className="link" href={`${site.links.github}/blob/main/website/src/content/docs/${doc.slug}.mdx`}>
            Edit this page on GitHub
          </a>
        </p>
      </article>
      <div className="hidden xl:block">
        <div className="sticky top-24">
          <TableOfContents headings={headingsOf(source)} />
        </div>
      </div>
      <JsonLd
        data={{
          "@type": "BreadcrumbList",
          itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, ...c })),
        }}
      />
      <JsonLd
        data={{
          "@type": "TechArticle",
          headline: doc.title,
          description: doc.description,
          url: `${site.url}${docHref(doc.slug)}`,
        }}
      />
    </div>
  );
}
