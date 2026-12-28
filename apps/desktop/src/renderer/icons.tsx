// 16px line icons drawn for PULSE. Decorative: every use sits next to a text name.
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
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="16"
      height="16"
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
