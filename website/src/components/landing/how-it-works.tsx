"use client";

import { useEffect, useRef, useState } from "react";
import { AppShot, type ShotName } from "@/components/app-shot";

interface Step {
  readonly title: string;
  readonly text: string;
  readonly shot: ShotName;
  readonly alt: string;
}
const STEPS: readonly Step[] = [
  {
    title: "Create a project",
    text: "One project per site, with an environment for each place it runs: local, staging, production.",
    shot: "projects",
    alt: "The Projects view with a project and its environments",
  },
  {
    title: "Configure the recording",
    text: "Choose what you want to find out, and the conditions: device, network, processor, cache. They are stored with every session.",
    shot: "setup",
    alt: "Recording setup with capture mode, device and network",
  },
  {
    title: "Record the page",
    text: "Chrome opens with a fresh profile. Use the page yourself, or let a journey repeat the same steps.",
    shot: "live",
    alt: "The Live view of a recording",
  },
  {
    title: "Inspect the evidence",
    text: "One selection connects all views. Pick a request and see what asked for it, and what ran at the same time.",
    shot: "timeline-cpu",
    alt: "The timeline of the recording",
  },
  {
    title: "Identify the bottleneck",
    text: "Findings name the problem, how sure the rule is, what to change, and how to test again.",
    shot: "findings",
    alt: "The Findings view",
  },
  {
    title: "Compare and report",
    text: "Record again after the change. Get a verdict for each metric, and export a report for your team.",
    shot: "compare",
    alt: "The comparison of two groups of sessions",
  },
];

/** The page scrolls normally. Scrolling only draws the line and changes the picture next to the steps. */
export function HowItWorks() {
  const list = useRef<HTMLOListElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    // The pictures stand between the steps on small screens, so there is nothing to synchronize.
    if (!matchMedia("(min-width: 64rem)").matches) return;
    let revert: (() => void) | undefined;
    let unmounted = false;
    const start = async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (unmounted || !list.current) return;
      gsap.registerPlugin(ScrollTrigger);
      const context = gsap.context(() => {
        gsap.fromTo(
          line.current,
          { scaleY: 0 },
          {
            scaleY: 1,
            ease: "none",
            scrollTrigger: { trigger: list.current, start: "top center", end: "bottom center", scrub: true },
          },
        );
        for (const [index, step] of [...(list.current?.children ?? [])].entries())
          ScrollTrigger.create({
            trigger: step,
            start: "top center",
            end: "bottom center",
            onToggle: (self) => self.isActive && setCurrent(index),
          });
      });
      revert = () => context.revert();
    };
    // Loaded when the section comes near, not with the page.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        start().catch((error: unknown) => console.error("The steps cannot follow the scroll position:", error));
      },
      { rootMargin: "600px" },
    );
    if (list.current) observer.observe(list.current);
    return () => {
      unmounted = true;
      observer.disconnect();
      revert?.();
    };
  }, []);

  return (
    <div className="mt-14 grid gap-14 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div className="relative">
        <div aria-hidden="true" className="absolute inset-y-0 left-0 w-px bg-border" />
        <div ref={line} aria-hidden="true" className="absolute inset-y-0 left-0 w-0.5 origin-top bg-primary" />
        <ol ref={list} className="pl-7">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="pb-14 last:pb-0 lg:flex lg:min-h-[42vh] lg:flex-col lg:justify-center lg:pb-0"
            >
              <h3 className="text-xl font-semibold">
                <span className="mr-2 text-primary tabular-nums">{index + 1}</span>
                {step.title}
              </h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">{step.text}</p>
              <AppShot name={step.shot} alt={step.alt} sizes="100vw" className="mt-5 lg:hidden" />
            </li>
          ))}
        </ol>
      </div>
      <div className="hidden lg:block">
        <div className="sticky top-28 aspect-[2720/1640]">
          {STEPS.map((step, index) => (
            <div
              key={step.title}
              aria-hidden={index !== current}
              className={`absolute inset-0 flex items-center transition-opacity duration-300 ${index === current ? "opacity-100" : "opacity-0"}`}
            >
              <AppShot name={step.shot} alt={step.alt} sizes="52rem" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
