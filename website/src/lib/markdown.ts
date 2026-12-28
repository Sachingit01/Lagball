// Headings and searchable text of a Markdown file. Used by the table of contents and by the search index.
import GithubSlugger from "github-slugger";

export interface Heading {
  readonly id: string;
  readonly text: string;
  readonly level: 2 | 3;
}
export interface Section {
  /** Null for the text before the first heading. */
  readonly heading: Heading | null;
  readonly text: string;
}

const plain = (line: string) =>
  line
    .replace(/<\/?[A-Za-z][^>]*>/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*]/g, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const withoutMarker = (line: string) => line.replace(/^\s*(?:[-#>]+|\d+\.)\s+/, "");

/** The ids match rehype-slug, which uses the same slugger on every heading in order. */
export function sectionsOf(markdown: string): Section[] {
  const slugger = new GithubSlugger();
  const sections: { heading: Heading | null; lines: string[] }[] = [{ heading: null, lines: [] }];
  let fenced = false;
  for (const line of markdown.split("\n")) {
    if (line.trimStart().startsWith("```")) {
      fenced = !fenced;
      continue;
    }
    const match = fenced ? null : /^(#{1,6})\s+(.+)$/.exec(line);
    if (match?.[1] && match[2]) {
      const text = plain(match[2]);
      const id = slugger.slug(text);
      const level = match[1].length;
      if (level === 2 || level === 3) {
        sections.push({ heading: { id, text, level }, lines: [] });
        continue;
      }
    }
    if (!/^[\s|:-]*$/.test(line)) sections.at(-1)?.lines.push(plain(withoutMarker(line)));
  }
  return sections.map(({ heading, lines }) => ({ heading, text: lines.filter(Boolean).join(" ") }));
}

export const headingsOf = (markdown: string): Heading[] =>
  sectionsOf(markdown).flatMap((s) => (s.heading ? [s.heading] : []));
