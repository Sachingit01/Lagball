"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { Tabs } from "radix-ui";
import { useState } from "react";
import { AppShot, type ShotName } from "@/components/app-shot";

interface Instrument {
  readonly name: string;
  readonly question: string;
  readonly text: string;
  readonly shot: ShotName;
  readonly alt: string;
  readonly doc: string;
}
const INSTRUMENTS: readonly Instrument[] = [
  {
    name: "Live",
    question: "What is happening right now?",
    text: "Web Vitals as they are reported, heap, main thread, DOM size, console and errors, while you use the page.",
    shot: "live",
    alt: "The Live view with vitals, four charts and the console",
    doc: "live-monitoring",
  },
  {
    name: "Timeline",
    question: "What happened at the same time?",
    text: "Vitals, main thread, requests and functions on one clock. Zoom, search, select a range and leave a note.",
    shot: "timeline-cpu",
    alt: "The timeline with a long task in red above requests and sampled functions",
    doc: "timeline-and-tracing",
  },
  {
    name: "CPU",
    question: "Which function takes the time?",
    text: "Sampled every 200 microseconds, shown bottom-up, as a call tree and as a flame graph.",
    shot: "flame-graph",
    alt: "A flame graph of sampled JavaScript functions",
    doc: "cpu-profiling",
  },
  {
    name: "Memory",
    question: "What keeps this object alive?",
    text: "Compare heap snapshots, list objects by constructor and follow the path that holds one of them.",
    shot: "memory",
    alt: "Objects of a heap snapshot and the retaining path of one of them",
    doc: "memory-analysis",
  },
  {
    name: "Rendering",
    question: "Why does it stutter?",
    text: "Slow frames, time spent in style, layout and paint, and every layout shift with the elements that moved.",
    shot: "rendering",
    alt: "Frame statistics, slow frames and rendering work",
    doc: "rendering",
  },
  {
    name: "Coverage",
    question: "How much of this code ran?",
    text: "Used and unused JavaScript and CSS, by file. With a local source map, by original file.",
    shot: "coverage",
    alt: "Used and unused code of each script and stylesheet",
    doc: "coverage",
  },
  {
    name: "Audit",
    question: "What do the standard checks say?",
    text: "Lighthouse and axe-core in a separate browser. Modelled values are labeled and never mixed with measured ones.",
    shot: "audit",
    alt: "Lighthouse category scores and audits",
    doc: "audits-and-findings",
  },
  {
    name: "Resources",
    question: "What does the page consist of?",
    text: "Images larger than they are shown, fonts, preloads, third parties, and the packages in your bundle.",
    shot: "resources",
    alt: "Document size, images and fonts of a page",
    doc: "resources",
  },
];

export function Instruments() {
  const [value, setValue] = useState("Live");
  const current = INSTRUMENTS.find((i) => i.name === value);
  return (
    <Tabs.Root value={value} onValueChange={setValue} className="mt-12">
      <Tabs.List aria-label="Views" className="flex overflow-x-auto border-b">
        {INSTRUMENTS.map((i) => (
          <Tabs.Trigger
            key={i.name}
            value={i.name}
            className="relative shrink-0 px-4 py-3 text-muted-foreground transition-colors -outline-offset-2 first:pl-0 hover:text-foreground data-[state=active]:text-foreground"
          >
            {i.name}
            {i.name === value && (
              <m.span layoutId="instrument" className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" />
            )}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {current && (
        <Tabs.Content value={current.name} className="pt-8">
          <div className="grid gap-x-12 gap-y-3 md:grid-cols-[1fr_1.3fr]">
            <h3 className="text-2xl font-semibold">{current.question}</h3>
            <p className="leading-relaxed text-muted-foreground">
              {current.text}{" "}
              <Link className="link whitespace-nowrap text-foreground" href={`/docs/${current.doc}`}>
                How to read it
              </Link>
            </p>
          </div>
          <div className="mt-8 aspect-[2720/1640]">
            <AnimatePresence mode="wait" initial={false}>
              <m.div
                key={current.name}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14 }}
              >
                <AppShot name={current.shot} alt={current.alt} sizes="(min-width: 82rem) 76rem, 100vw" />
              </m.div>
            </AnimatePresence>
          </div>
        </Tabs.Content>
      )}
    </Tabs.Root>
  );
}
