"use client";

import { useEffect, useState } from "react";
import type { Heading } from "@/lib/markdown";

/** Highlights the last heading that passed the top of the window. */
export function TableOfContents({ headings }: { headings: readonly Heading[] }) {
  const [current, setCurrent] = useState(headings[0]?.id);
  useEffect(() => {
    const targets = headings.map((h) => document.getElementById(h.id)).filter((e) => e !== null);
    const update = () => {
      const passed = targets.filter((e) => e.getBoundingClientRect().top < 140);
      setCurrent((passed.at(-1) ?? targets[0])?.id);
    };
    const observer = new IntersectionObserver(update, { rootMargin: "-120px 0px -60% 0px", threshold: [0, 1] });
    for (const target of targets) observer.observe(target);
    return () => observer.disconnect();
  }, [headings]);
  if (!headings.length) return null;
  return (
    <nav aria-label="On this page" className="text-sm">
      <h2 className="font-semibold">On this page</h2>
      <ul className="mt-2 border-l">
        {headings.map((h) => (
          <li key={h.id}>
            <a
              href={`#${h.id}`}
              aria-current={h.id === current ? "location" : undefined}
              className={`-ml-px block border-l border-transparent py-1 pr-2 text-muted-foreground transition-colors hover:text-foreground aria-[current]:border-primary aria-[current]:text-foreground ${h.level === 3 ? "pl-7" : "pl-4"}`}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
