// 16px line icons drawn for Lagball. Decorative: every use sits next to a text name.
const PATHS = {
  projects: "M2 4h4l1.5 2H14v7H2z",
  record: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  sessions: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 5v3.2l2.2 1.3",
  findings: "M8 2 14.5 13.5h-13zM8 6.5v3M8 11.6v.1",
  live: "M1.5 8h3l2-5 3 10 2-5h3",
  network: "M2 4h7M5 8h7M8 12h6",
  timeline: "M2 2v12h12M4.5 5h4M7 8h5M5.5 11h3",
  cpu: "M4.5 4.5h7v7h-7zM6.5 2v2.5M9.5 2v2.5M6.5 11.5V14M9.5 11.5V14M2 6.5h2.5M2 9.5h2.5M11.5 6.5H14M11.5 9.5H14",
  audit: "M3 2.5h10v11H3zM5.5 8l1.7 1.7L10.8 6",
  elements: "M2.5 2.5h4v3h-4zM9.5 6.500h4v3h-4zM9.5 11h4v3h-4zM4.5 5.500V12.500h5M4.5 8h5",
  console: "M2 3h12v10H2zM4.5 6 7 8l-2.500 2M8.500 10.500h3",
  sources: "M3.500 1.500h6l3 3v10h-9zM9.500 1.500v3h3M7 7.500 5.500 9.500 7 11.500M9 7.500l1.500 2-1.500 2",
  application: "M2 3h12v3H2zM2 7.500h12v3H2zM2 12h12v2H2zM4 4.500h1M4 9h1",
  rendering: "M2 3h12v8H2zM6 14h4M8 11v3",
  memory: "M3 3.5c0-2 10-2 10 0v9c0 2-10 2-10 0zM3 3.5c0 2 10 2 10 0M3 8c0 2 10 2 10 0",
  coverage: "M5.5 4 2 8l3.5 4M10.5 4 14 8l-3.5 4",
  resources: "M8 1.8 14 5v6l-6 3.2L2 11V5zM2 5l6 3 6-3M8 8v6",
  journeys:
    "M4 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12 9.500a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM5.5 5H11v2H5v4h5.5",
  experiments: "M6 2h4M7 2v4L3 13.5h10L9 6V2M5 10h6",
  compare: "M2 3h4.5v10H2zM9.5 6H14v7H9.5z",
  budgets: "M2 12a6 6 0 0 1 12 0M8 12l3-4",
  reports: "M3.5 1.5h6l3 3v10h-9zM9 1.5V5h3.5M5.5 8.5h5M5.5 11h5",
  settings: "M2 4.5h12M2 11.5h12M5.5 2.5v4M10.5 9.500v4",
  inspector: "M2 3h12v10H2zM10 3v10",
  log: "M2 3h12v10H2zM2 10h12",
  search: "M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.5 10.500 14 14",
  stop: "M4 4h8v8H4z",
  theme: "M8 2.5a5.5 5.5 0 1 0 0 11zM8 2.500a5.500 5.5 0 0 1 0 11",
  sidebar: "M2 3h12v10H2zM6 3v10",
  split: "M2 3h12v10H2zM8 3v10",
  tabs: "M2 5.5h12V13H2zM2 5.500V3h5v2.5",
  close: "M4 4l8 8M12 4l-8 8",
  overview: "M2.500 2.500h5v6h-5zM9.500 2.500h4v3h-4zM9.500 7.500h4v6h-4zM2.500 10.500h5v3h-5z",
  browser: "M2 3h12v10H2zM2 6h12M4 4.500h.1M6 4.500h.1",
  ai: "M7 2.500l1.300 3.700L12 7.500l-3.700 1.300L7 12.500 5.700 8.800 2 7.500l3.700-1.300zM12.500 2v3M11 3.500h3M12.500 11v3M11 12.500h3",
  copy: "M5.500 5.500h8v8h-8zM10.500 5.500v-3h-8v8h3",
  critical: "M5.500 2h5L14 5.500v5L10.500 14h-5L2 10.500v-5zM8 5v3.500M8 10.800v.1",
  warning: "M8 2 14.500 13.500h-13zM8 6.500v3M8 11.600v.1",
  info: "M8 2.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11zM8 7.500v3.300M8 5.200v.1",
  good: "M8 2.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11zM5.500 8.200l1.800 1.800 3.200-3.800",
  back: "M9.500 3.500 5 8l4.500 4.500",
  forward: "M6.500 3.500 11 8l-4.500 4.500",
  reload: "M13 8a5 5 0 1 1-1.500-3.600M13 2.500v3h-3",
  chevron: "M4.500 6.500 8 10l3.500-3.500",
  desktop: "M2 3h12v7.500H2zM5.500 13.500h5M8 10.500v3",
  laptop: "M3.500 3.500h9v6.500h-9zM1.500 12.500h13",
  tablet: "M3.500 2h9v12h-9zM7.500 12h1",
  mobile: "M5 1.500h6v13H5zM7.500 12.500h1",
  rotate:
    "M2.500 2.500h5v5.500M2.500 2.500V11H5M7 8.500h7v5H7zM10.500 2.500a3 3 0 0 1 3 3M12.200 4.700l1.300 1.300 1.200-1.300",
  pick: "M7 13.500H2.500v-11h11V7M8 8l5.500 2-2.400 1.100L10 13.500z",
  edit: "M10.500 3 13 5.500 5.500 13H3v-2.500z",
  trash: "M3 4.500h10M6 4.500V3h4v1.500M4.500 4.500 5 13.500h6l.500-9",
  plus: "M8 3v10M3 8h10",
  play: "M5 3l8 5-8 5z",
  pause: "M5.500 3.500v9M10.500 3.500v9",
  pin: "M6 2.500h4l-.500 4 2 2.500h-7l2-2.500zM8 9v5",
  zoomIn: "M7 2.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zM10.500 10.500 14 14M7 5v4M5 7h4",
  zoomOut: "M7 2.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zM10.500 10.500 14 14M5 7h4",
  arrow: "M3 8h10M9 4l4 4-4 4",
  bottom: "M2 3h12v10H2zM2 9h12",
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
      strokeLinecap="round"
      className="shrink-0"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
