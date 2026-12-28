import { cn } from "cn";
import Image, { type StaticImageData } from "next/image";
import audit from "../shots/audit.webp";
import budgets from "../shots/budgets.webp";
import compare from "../shots/compare.webp";
import coverage from "../shots/coverage.webp";
import experiment from "../shots/experiment.webp";
import findings from "../shots/findings.webp";
import flameGraph from "../shots/flame-graph.webp";
import journeyEditor from "../shots/journey-editor.webp";
import live from "../shots/live.webp";
import memory from "../shots/memory.webp";
import network from "../shots/network.webp";
import projects from "../shots/projects.webp";
import rendering from "../shots/rendering.webp";
import reports from "../shots/reports.webp";
import resources from "../shots/resources.webp";
import sessions from "../shots/sessions.webp";
import settings from "../shots/settings.webp";
import setup from "../shots/setup.webp";
import timelineCpu from "../shots/timeline-cpu.webp";

/** Taken from the running application by its own tests. They show test pages, never a real website. */
const SHOTS = {
  audit,
  budgets,
  compare,
  coverage,
  experiment,
  findings,
  "flame-graph": flameGraph,
  "journey-editor": journeyEditor,
  live,
  memory,
  network,
  projects,
  rendering,
  reports,
  resources,
  sessions,
  settings,
  setup,
  "timeline-cpu": timelineCpu,
} as const satisfies Record<string, StaticImageData>;
export type ShotName = keyof typeof SHOTS;

interface Props {
  readonly name: ShotName;
  readonly alt: string;
  readonly sizes: string;
  readonly priority?: boolean;
  readonly className?: string;
}

export function AppShot({ name, alt, sizes, priority = false, className }: Props) {
  return (
    <Image
      src={SHOTS[name]}
      alt={alt}
      sizes={sizes}
      quality={82}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      className={cn("h-auto w-full rounded-md border", className)}
    />
  );
}
