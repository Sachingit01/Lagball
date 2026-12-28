import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { allDocs, docHref } from "@/config/docs";
import { sectionsOf } from "./markdown.ts";
import type { SearchEntry } from "./search.ts";

export const readDoc = (slug: string) => readFile(join(process.cwd(), "src/content/docs", `${slug}.mdx`), "utf8");

export async function searchIndex(): Promise<SearchEntry[]> {
  const pages = await Promise.all(
    allDocs.map(async (doc) =>
      sectionsOf(await readDoc(doc.slug)).map(({ heading, text }) => ({
        href: `${docHref(doc.slug)}${heading ? `#${heading.id}` : ""}`,
        page: doc.title,
        section: doc.section,
        heading: heading?.text ?? "",
        text: heading ? text : `${doc.description} ${text}`,
      })),
    ),
  );
  return pages.flat();
}
