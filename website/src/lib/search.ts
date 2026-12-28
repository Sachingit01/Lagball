// Search over the documentation, in the browser. The index is a static file, so there is no search service.
export interface SearchEntry {
  readonly href: string;
  readonly page: string;
  readonly section: string;
  /** Empty for the introduction of a page. */
  readonly heading: string;
  readonly text: string;
}

const MAX_RESULTS = 12;

/** Every word has to occur. A match in a title counts more than one in the text. O(entries x words). */
export function search(entries: readonly SearchEntry[], query: string): SearchEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return entries
    .map((entry) => {
      const page = entry.page.toLowerCase();
      const heading = entry.heading.toLowerCase();
      const text = entry.text.toLowerCase();
      let score = 0;
      for (const word of words) {
        const points =
          (page.includes(word) ? (entry.heading ? 3 : 8) : 0) +
          (heading.includes(word) ? 6 : 0) +
          (text.includes(word) ? 1 : 0);
        if (!points) return { entry, score: 0 };
        score += points;
      }
      return { entry, score };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_RESULTS)
    .map((hit) => hit.entry);
}
