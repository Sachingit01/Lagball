// The one place for product, repository and navigation facts. Pages must not repeat them.
const repository = "Sachingit01/Lagball";
const github = `https://github.com/${repository}`;

/** Vercel provides the production domain. Set NEXT_PUBLIC_SITE_URL for a custom domain or another host. */
const url =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

export const site = {
  name: "Lagball",
  tagline: "Advanced Web Performance Studio",
  title: "Lagball: Advanced Web Performance Studio",
  description:
    "Record, inspect, diagnose, and optimize web performance with a unified desktop workspace built for developers who want to understand what happens beyond the browser.",
  url,
  repository,
  license: "Apache-2.0",
  links: {
    github,
    issues: `${github}/issues`,
    newIssue: `${github}/issues/new`,
    pulls: `${github}/pulls`,
    releases: `${github}/releases`,
    chrome: "https://www.google.com/chrome/",
  },
} as const;

export const mainNav = [
  { href: "/features", label: "Features" },
  { href: "/docs", label: "Documentation" },
  { href: "/changelog", label: "Changelog" },
] as const;

export const footerNav = [
  {
    title: "Product",
    links: [
      { href: "/features", label: "Features" },
      { href: "/downloads", label: "Downloads" },
      { href: "/changelog", label: "Changelog" },
      { href: "/roadmap", label: "Roadmap" },
    ],
  },
  {
    title: "Learn",
    links: [
      { href: "/docs", label: "Documentation" },
      { href: "/docs/quick-start", label: "Quick start" },
      { href: "/docs/performance-metrics", label: "Performance metrics" },
      { href: "/troubleshooting", label: "Troubleshooting" },
    ],
  },
  {
    title: "Project",
    links: [
      { href: site.links.github, label: "GitHub" },
      { href: "/contributing", label: "Contributing" },
      { href: "/license", label: "License" },
      { href: "/privacy", label: "Privacy" },
    ],
  },
] as const;
