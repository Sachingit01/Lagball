import { evaluate } from "@mdx-js/mdx";
import rehypeShiki from "@shikijs/rehype";
import type { MDXComponents } from "mdx/types";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import * as runtime from "react/jsx-runtime";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { AppShot, type ShotName } from "@/components/app-shot";
import { CopyButton } from "@/components/copy-button";

function Callout({ title, tone, children }: { title: string; tone: string; children: ReactNode }) {
  return (
    <aside className={`border-l-2 bg-muted py-3 pr-4 pl-4 ${tone}`} aria-label={title}>
      <p className="text-sm font-semibold">{title}</p>
      <div className="mt-1 text-[0.95rem]">{children}</div>
    </aside>
  );
}

const components: MDXComponents = {
  a: ({ href = "", children }) =>
    href.startsWith("/") ? <Link href={href}>{children}</Link> : <a href={href}>{children}</a>,
  pre: (props: ComponentProps<"pre">) => (
    <div className="relative overflow-hidden rounded-md border bg-card">
      <pre {...props} />
      <CopyButton className="absolute top-2 right-2" />
    </div>
  ),
  table: (props) => (
    <div className="relative overflow-x-auto">
      <table {...props} />
    </div>
  ),
  Note: ({ children }: { children: ReactNode }) => (
    <Callout title="Note" tone="border-l-primary">
      {children}
    </Callout>
  ),
  Warning: ({ children }: { children: ReactNode }) => (
    <Callout title="Important" tone="border-l-warning">
      {children}
    </Callout>
  ),
  Shot: ({ name, alt }: { name: ShotName; alt: string }) => (
    <AppShot name={name} alt={alt} sizes="(min-width: 48rem) 44rem, 100vw" />
  ),
};

/**
 * Compiles on the server. `md` is for text that this repository does not control, such as release notes:
 * it has no components and no expressions, and HTML in it is dropped.
 */
export async function renderMarkdown(source: string, format: "mdx" | "md" = "mdx"): Promise<ReactNode> {
  const { default: Content } = await evaluate(source, {
    ...runtime,
    baseUrl: import.meta.url,
    format,
    remarkPlugins: [remarkGfm],
    rehypePlugins: [
      ...(format === "mdx" ? [rehypeSlug] : []),
      [
        rehypeShiki,
        {
          themes: { light: "github-light-high-contrast", dark: "github-dark-high-contrast" },
          defaultColor: false,
          langs: ["bash", "json", "yaml", "text"],
          fallbackLanguage: "text",
        },
      ],
    ],
  });
  return <Content components={components} />;
}
