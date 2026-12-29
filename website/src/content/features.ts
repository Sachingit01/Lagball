import type { ShotName } from "@/components/app-shot";

interface Feature {
  readonly title: string;
  readonly text: string;
  readonly doc: string;
}
interface FeatureGroup {
  readonly id: string;
  readonly title: string;
  readonly intro: string;
  readonly shot: ShotName;
  readonly alt: string;
  readonly features: readonly Feature[];
}

/** The same groups as in the sidebar of the application. */
export const FEATURE_GROUPS: readonly FeatureGroup[] = [
  {
    id: "start",
    title: "Start",
    intro: "Enter an address and see how the page is doing.",
    shot: "overview",
    alt: "Web vitals of a recording, what to fix first and what was loaded",
    features: [
      {
        title: "Overview",
        text: "Web Vitals against their thresholds, the problems to fix first, what was loaded, when the page could not respond, and how sessions changed over time.",
        doc: "application-overview",
      },
      {
        title: "Guided tour",
        text: "Eleven short steps that light up each part of the app and say what it does. Nothing is recorded or changed.",
        doc: "application-overview",
      },
    ],
  },
  {
    id: "capture",
    title: "Measure",
    intro: "Record a page under conditions you can repeat.",
    shot: "setup",
    alt: "Recording setup with capture mode, device, network and time limit",
    features: [
      {
        title: "Projects and sessions",
        text: "A project holds the environments, recordings, journeys and budgets of one site. Label sessions, give them a release name, pin a baseline.",
        doc: "projects-and-sessions",
      },
      {
        title: "Recording conditions",
        text: "Four devices, five network settings, processor slowdown from 1 to 20, cold or warm cache, locale, time zone and blocked requests.",
        doc: "recording-configuration",
      },
      {
        title: "Six capture modes",
        text: "From lightweight vitals to a full heap snapshot. One at a time, because two heavy collectors would disturb each other.",
        doc: "recording-configurations",
      },
    ],
  },
  {
    id: "diagnose",
    title: "Diagnose",
    intro: "Go from a number to its cause.",
    shot: "findings",
    alt: "Findings with severity, confidence, fix, retest and evidence",
    features: [
      {
        title: "Findings with evidence",
        text: "Fixed rules, not a language model. Each finding has a severity, a confidence, a fix, a way to test again, and links to what was recorded.",
        doc: "audits-and-findings",
      },
      {
        title: "Fix with AI",
        text: "A prompt for each problem, with severity, evidence, location and how to verify. Copy one or all into the assistant you use.",
        doc: "fix-with-ai",
      },
      {
        title: "Live monitoring",
        text: "Web Vitals, heap, main thread, DOM size, console messages and errors while the page runs.",
        doc: "live-monitoring",
      },
      {
        title: "Network waterfall",
        text: "Seven phases per request, with headers, payload, response and timing in tabs, groups by origin, and what the headers mean for a repeat visit. Up to 20,000 requests.",
        doc: "network-analysis",
      },
      {
        title: "Timeline and tracing",
        text: "Vitals, main thread, requests and functions on one clock, with search, zoom and notes.",
        doc: "timeline-and-tracing",
      },
      {
        title: "CPU profiling",
        text: "Bottom-up, call tree and flame graph from samples every 200 microseconds.",
        doc: "cpu-profiling",
      },
      {
        title: "Audits",
        text: "Lighthouse for mobile or desktop, with throttling of your choice and the largest savings first, and axe-core for accessibility.",
        doc: "audits-and-findings",
      },
    ],
  },
  {
    id: "debug",
    title: "Browser",
    intro: "Look into a page while it is open.",
    shot: "sources",
    alt: "A page stopped at a breakpoint in an original TypeScript file, with the call stack and variables",
    features: [
      {
        title: "Elements",
        text: "The document as a tree, the rules that apply to an element, computed styles, listeners, and CSS you can change while you watch.",
        doc: "debug-browser",
      },
      {
        title: "Console",
        text: "Messages, errors and warnings of the page, and a line to run JavaScript in it, also inside a paused function.",
        doc: "debug-browser",
      },
      {
        title: "Sources",
        text: "Scripts and the original files of their source maps, breakpoints with conditions, stepping, call stack and variables.",
        doc: "debug-browser",
      },
      {
        title: "Application",
        text: "Cookies, local and session storage, IndexedDB, caches and service workers: read, change and clear them.",
        doc: "debug-browser",
      },
    ],
  },
  {
    id: "labs",
    title: "Deep dive",
    intro: "Look closely at one part of the page.",
    shot: "memory",
    alt: "The objects of a heap snapshot and the path that retains one of them",
    features: [
      {
        title: "Rendering",
        text: "Slow frames, dropped frames, time spent in style, layout and paint, and each layout shift with the elements that moved.",
        doc: "rendering",
      },
      {
        title: "Memory",
        text: "Heap snapshots, growth between two of them, suspected leaks from three or more, detached elements, and the path that keeps an object alive.",
        doc: "memory-analysis",
      },
      {
        title: "Coverage",
        text: "JavaScript and CSS that ran and did not run, down to the character, with local source maps.",
        doc: "coverage",
      },
      {
        title: "Resources",
        text: "Images larger than shown, fonts, preloads, first and third parties, and the contents of your bundle.",
        doc: "resources",
      },
    ],
  },
  {
    id: "verify",
    title: "Verify",
    intro: "Show that the change helped, and keep it that way.",
    shot: "compare",
    alt: "A comparison with a verdict and a reason for each metric",
    features: [
      {
        title: "User journeys",
        text: "Record your clicks as steps, or write them. Each step finds its element by role, label or test id, and secrets stay in memory.",
        doc: "user-journeys",
      },
      {
        title: "Controlled experiments",
        text: "Change one setting, alternate both sides, and run each up to 20 times.",
        doc: "experiments",
      },
      {
        title: "Session comparison",
        text: "Medians, ranges and a verdict. If the conditions differ, Lagball says so and gives none.",
        doc: "session-comparison",
      },
      {
        title: "Performance budgets",
        text: "Limits for metrics, resources and measures of your own, absolute or against a baseline. Also in CI, with an exit code.",
        doc: "performance-budgets",
      },
      {
        title: "Reports",
        text: "HTML, PDF, JSON, CSV, HAR, and an archive that another Lagball can open.",
        doc: "reports",
      },
    ],
  },
];
