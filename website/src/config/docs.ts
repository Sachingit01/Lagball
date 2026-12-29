// Order, titles and descriptions of the documentation. Each slug is a file in src/content/docs.
export interface DocPage {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
}
interface DocSection {
  readonly title: string;
  readonly pages: readonly DocPage[];
}
const page = (slug: string, title: string, description: string): DocPage => ({ slug, title, description });

/** The introduction is served at /docs itself. */
export const INTRODUCTION = "introduction";

export const docsNav: readonly DocSection[] = [
  {
    title: "Getting started",
    pages: [
      page(INTRODUCTION, "Introduction", "What Lagball is, what it is good at, and what it leaves to other tools."),
      page("installation", "Installation", "Install Lagball on Windows, macOS or Ubuntu, and remove it again."),
      page(
        "system-requirements",
        "System requirements",
        "Supported systems, the browser Lagball needs, and disk space.",
      ),
      page("quick-start", "Quick start", "From an empty window to the first finding in five steps."),
      page(
        "application-overview",
        "Application overview",
        "The sidebar, the toolbar, the evidence inspector and the keyboard.",
      ),
      page(
        "first-recording",
        "First performance recording",
        "Record a page, read the result, change something and check it.",
      ),
    ],
  },
  {
    title: "Core concepts",
    pages: [
      page(
        "projects-and-sessions",
        "Projects and sessions",
        "How recordings are organized, labeled, pinned and deleted.",
      ),
      page(
        "recording-configurations",
        "Recording configurations",
        "Capture modes and the conditions a recording runs under.",
      ),
      page(
        "performance-metrics",
        "Performance metrics",
        "Every metric Lagball stores, its unit and its practical threshold.",
      ),
      page(
        "evidence-inspection",
        "Evidence inspection",
        "How a selection connects requests, tasks, functions and vitals.",
      ),
      page("browser-integration", "Browser integration", "How Lagball starts, controls and isolates Google Chrome."),
    ],
  },
  {
    title: "Feature guides",
    pages: [
      page("live-monitoring", "Live monitoring", "Web Vitals, heap, main thread and console while the page runs."),
      page("network-analysis", "Network analysis", "The request table, the waterfall, timing phases and origins."),
      page("timeline-and-tracing", "Timeline and tracing", "Main thread, network, vitals and CPU on one clock."),
      page("cpu-profiling", "CPU profiling", "Sampled functions as a table, a call tree and a flame graph."),
      page("debug-browser", "Debug browser", "Elements, console, sources and storage of a page that is open now."),
      page("memory-analysis", "Memory analysis", "Heap snapshots, comparisons, retaining paths and allocations."),
      page("rendering", "Rendering", "Slow and dropped frames, rendering work and layout shifts."),
      page("coverage", "Coverage", "Which JavaScript and CSS ran during a recording."),
      page("audits-and-findings", "Audits and findings", "Lighthouse, axe-core and the rules that explain a session."),
      page("fix-with-ai", "Fix with AI", "Copy a prompt for each problem into the coding assistant you use."),
      page("resources", "Resources", "Images, fonts, preloads, third parties, DOM size and bundles."),
      page("user-journeys", "User journeys", "Repeatable steps with checks, named measures and secrets."),
      page("experiments", "Experiments", "Repeated runs, and runs that change exactly one setting."),
      page("session-comparison", "Session comparison", "Baseline against candidate, with a verdict and its reason."),
      page(
        "performance-budgets",
        "Performance budgets",
        "Limits with a warning and a failure level, in the app and in CI.",
      ),
      page("reports", "Reports", "HTML, PDF, JSON, CSV, HAR and the Lagball archive."),
    ],
  },
  {
    title: "Advanced guides",
    pages: [
      page("debugging-workflows", "Performance debugging workflows", "Which view to open for which symptom."),
      page(
        "identifying-bottlenecks",
        "Identifying bottlenecks",
        "Decide whether server, network, main thread or rendering is the limit.",
      ),
      page("network-throttling", "Network throttling", "The presets, their exact values and what they do not cover."),
      page(
        "reproducible-experiments",
        "Reproducible experiments",
        "Reduce variation, so that a difference means something.",
      ),
      page(
        "regression-analysis",
        "Performance regression analysis",
        "Compare releases and find which resource or function changed.",
      ),
      page("recording-configuration", "Recording configuration in detail", "Every setting, its range and its default."),
      page(
        "data-storage",
        "Data storage and management",
        "Where recordings are, how to back them up and how to delete them.",
      ),
    ],
  },
  {
    title: "Developer documentation",
    pages: [
      page("architecture", "Architecture overview", "Processes, packages and the path of a recording."),
      page("technology-stack", "Technology stack", "The runtime, the libraries and why they were chosen."),
      page("repository-structure", "Repository structure", "What each folder and package is responsible for."),
      page("local-development", "Local development", "Run Lagball from source and run its tests."),
      page("build-instructions", "Build instructions", "Build the app and the installers for each system."),
      page("command-line", "Command line", "Run recordings and budgets without a window, for example in CI."),
      page("contributing", "Contributing", "The rules a change has to follow."),
      page("troubleshooting", "Troubleshooting", "Known problems and what to do about them."),
      page("security-and-privacy", "Security and privacy", "Boundaries, redaction, and what to treat as sensitive."),
    ],
  },
];

export const allDocs: readonly (DocPage & { section: string })[] = docsNav.flatMap((section) =>
  section.pages.map((p) => ({ ...p, section: section.title })),
);
export const docHref = (slug: string) => (slug === INTRODUCTION ? "/docs" : `/docs/${slug}`);
