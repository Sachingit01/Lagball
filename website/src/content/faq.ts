interface Question {
  readonly question: string;
  readonly answer: string;
  readonly link: { readonly href: string; readonly label: string };
}
export const FAQ: readonly Question[] = [
  {
    question: "How do I install it?",
    answer:
      "Download the installer for your system and open it. Windows and macOS show a warning first, because the installers are not signed yet. Each release has checksums to verify the file.",
    link: { href: "/docs/installation", label: "Installation" },
  },
  {
    question: "Which systems are supported?",
    answer:
      "Windows x64, macOS on Apple silicon and Intel, and Ubuntu x64. All were tested automatically. Only Ubuntu was also tried by hand so far.",
    link: { href: "/downloads", label: "Downloads" },
  },
  {
    question: "What does my computer need?",
    answer:
      "Google Chrome, and free disk space for recordings: a single trace can reach 200 MB. No minimum for memory or processor has been established.",
    link: { href: "/docs/system-requirements", label: "System requirements" },
  },
  {
    question: "Does it work with Firefox, Safari or Edge?",
    answer: "No. Lagball records in the stable version of Google Chrome only. Mobile and tablet are emulated in it.",
    link: { href: "/docs/browser-integration", label: "Browser integration" },
  },
  {
    question: "Does Lagball use AI?",
    answer:
      "The findings come from fixed rules, not from a language model. Lagball can write a prompt for each problem, which you copy into an assistant of your choice. Lagball itself sends nothing to any of them.",
    link: { href: "/docs/fix-with-ai", label: "Fix with AI" },
  },
  {
    question: "Are my recordings uploaded?",
    answer:
      "No. They stay in a folder on your computer. There is no account and no telemetry. The page you record talks to its own servers, as in any visit.",
    link: { href: "/docs/security-and-privacy", label: "Security and privacy" },
  },
  {
    question: "Can I record pages behind a login, or pages on localhost?",
    answer:
      "Yes, both. Sign in once in a browser profile that belongs to the project. Lighthouse audits are the exception: they cannot use the login.",
    link: { href: "/docs/recording-configurations", label: "Recording configurations" },
  },
  {
    question: "Does it replace Chrome DevTools?",
    answer:
      "For many tasks, not for all. Lagball has a debug browser with elements, console, sources and storage. It covers one page at a time, without its workers, and does not edit scripts.",
    link: { href: "/docs/debug-browser#limits", label: "Limits of the debug browser" },
  },
  {
    question: "Does recording change the result?",
    answer:
      "Lightweight monitoring made no difference beyond the noise in a benchmark: a median of -1.1% over 15 pairs on one laptop. The other modes add overhead, so Lagball compares only sessions of the same mode.",
    link: { href: "/docs/recording-configurations", label: "Capture modes" },
  },
  {
    question: "What does it cost, and may I use it at work?",
    answer:
      "It is free and open source under Apache-2.0, which allows commercial use under its conditions. There is no paid version.",
    link: { href: "/license", label: "License" },
  },
  {
    question: "Something does not work. What now?",
    answer: "Known problems and their solutions are listed. If yours is missing, open an issue on GitHub.",
    link: { href: "/troubleshooting", label: "Troubleshooting" },
  },
];
