// The loading of this website, as the visitor's browser recorded it. Nothing here leaves the page.
export type Kind = "page" | "script" | "style" | "font" | "image" | "other";
export interface Span {
  readonly kind: Kind;
  readonly start: number;
  readonly end: number;
}
export interface PageLoad {
  readonly total: number;
  readonly spans: readonly Span[];
  readonly firstPaint: number | null;
}

export const LANES = 14;

export function kindOf(name: string, initiator: string): Kind {
  const path = name.split("?")[0] ?? "";
  if (/\.m?js$/.test(path) || initiator === "script") return "script";
  if (path.endsWith(".css")) return "style";
  if (/\.woff2?$/.test(path)) return "font";
  if (initiator === "img" || /\.(?:svg|png|webp|avif|ico)$/.test(path) || path.includes("/_next/image")) return "image";
  return "other";
}

/** Gives each span the first lane that is free at its start. Spans that find no lane are left out of the picture. */
export function toLanes(spans: readonly Span[], lanes = LANES): (Span & { lane: number })[] {
  const free = new Array<number>(lanes).fill(0);
  return [...spans]
    .sort((a, b) => a.start - b.start)
    .flatMap((span) => {
      const lane = free.findIndex((end) => end <= span.start);
      if (lane < 0) return [];
      free[lane] = span.end;
      return [{ ...span, lane }];
    });
}

const NAMES: Record<Kind, readonly [string, string]> = {
  page: ["the page itself", "the page itself"],
  script: ["script", "scripts"],
  style: ["stylesheet", "stylesheets"],
  font: ["font", "fonts"],
  image: ["image", "images"],
  other: ["other file", "other files"],
};

/** What was loading at one moment, in words. */
export function describe({ spans, firstPaint }: PageLoad, at: number): string {
  const counts = new Map<Kind, number>();
  for (const s of spans) if (s.start <= at && at < s.end) counts.set(s.kind, (counts.get(s.kind) ?? 0) + 1);
  const open = [...counts].map(([kind, n]) =>
    kind === "page" ? NAMES.page[0] : `${n} ${NAMES[kind][n === 1 ? 0 : 1]}`,
  );
  const paint = firstPaint === null ? "" : at < firstPaint ? "Nothing on the screen yet. " : "Content is visible. ";
  return `${paint}${open.length ? `Loading ${open.join(", ")}.` : "The network is quiet."}`;
}

/** Call it after the load event. Null if the browser offers no navigation timing. */
export function readPageLoad(): PageLoad | null {
  const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  if (!navigation?.loadEventStart) return null;
  const spans: Span[] = [{ kind: "page", start: navigation.fetchStart, end: navigation.responseEnd }];
  for (const r of performance.getEntriesByType("resource") as PerformanceResourceTiming[])
    if (r.startTime < navigation.loadEventStart)
      spans.push({ kind: kindOf(r.name, r.initiatorType), start: r.startTime, end: r.responseEnd });
  const paint = performance.getEntriesByName("first-contentful-paint")[0];
  const total = Math.ceil(Math.max(navigation.loadEventStart, paint?.startTime ?? 0, ...spans.map((s) => s.end)));
  return { total, spans, firstPaint: paint?.startTime ?? null };
}
