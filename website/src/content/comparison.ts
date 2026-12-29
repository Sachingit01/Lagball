// Statements about other tools, each from their own documentation, read on 2026-12-29.
interface Tool {
  readonly name: string;
  readonly source: { readonly label: string; readonly href: string } | null;
  readonly cells: readonly [string, string, string, string];
}
export const COMPARISON_ROWS = ["Runs", "Looks at", "Repeats and compares", "Choose it for"] as const;
export const COMPARISON: readonly Tool[] = [
  {
    name: "Lagball",
    source: null,
    cells: [
      "On your computer, with the installed Chrome",
      "Vitals, network, main thread, CPU, memory, rendering and coverage, connected by one selection",
      "Up to 20 runs per side, alternating, with a verdict for each metric",
      "Finding a cause, then proving that the fix worked",
    ],
  },
  {
    name: "Chrome DevTools",
    source: {
      label: "DevTools documentation",
      href: "https://developer.chrome.com/docs/devtools/performance/overview",
    },
    cells: [
      "Inside Chrome, on the page you have open",
      "Live LCP, CLS and INP, performance traces, and optional field data of real visitors",
      "Traces can be saved and loaded again",
      "Looking into an open page at once, and debugging it",
    ],
  },
  {
    name: "Lighthouse",
    source: { label: "Lighthouse documentation", href: "https://developer.chrome.com/docs/lighthouse/overview" },
    cells: [
      "In DevTools, on the command line, as a Node module, in PageSpeed Insights",
      "Audits for performance, accessibility, best practices and SEO",
      "Each run gives a report with a score per category",
      "A quick check with advice. Lagball includes it",
    ],
  },
  {
    name: "WebPageTest",
    source: { label: "WebPageTest repository", href: "https://github.com/catchpoint/WebPageTest.api-nodejs" },
    cells: [
      "On remote test machines, or on an instance you install",
      "Waterfalls and video, from a location and connection you choose",
      "Several runs, with the median run",
      "Seeing a public page from other places in the world",
    ],
  },
];
