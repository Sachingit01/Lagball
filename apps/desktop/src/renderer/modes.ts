// What a recording can collect, in the words of the question that it answers.
import type { CaptureConfig } from "@lagball/contracts";
import type { IconName } from "./icons.tsx";
import type { PanelId } from "./workspace.tsx";

export type Mode = CaptureConfig["mode"];
export const MODES: Record<Mode, { title: string; question: string; icon: IconName; result: PanelId }> = {
  lightweight: {
    title: "Vitals and network",
    question: "How fast does it feel, and what is loaded? Adds the least overhead.",
    icon: "live",
    result: "findings",
  },
  trace: {
    title: "Main thread",
    question: "What keeps the browser busy, moment by moment?",
    icon: "timeline",
    result: "timeline",
  },
  cpu: { title: "CPU profile", question: "Which functions take the time?", icon: "cpu", result: "cpu" },
  rendering: {
    title: "Rendering",
    question: "Which frames are slow, and what moves on the page?",
    icon: "rendering",
    result: "rendering",
  },
  memory: {
    title: "Memory",
    question: "What stays in memory? Allows heap snapshots.",
    icon: "memory",
    result: "memory",
  },
  coverage: {
    title: "Coverage",
    question: "How much of the code and CSS is used?",
    icon: "coverage",
    result: "coverage",
  },
};
