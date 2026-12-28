"use client";

import * as m from "motion/react-m";
import { useState } from "react";
import { FIXTURE_REQUESTS, FIXTURE_TOTAL_MS } from "@/content/fixture";

const TICKS = [0, 100, 200, 300];
const share = (ms: number) => `${(ms / FIXTURE_TOTAL_MS) * 100}%`;
const SLOWEST = 2; // the image that decides LCP

/** A recording to explore. Each row is a button that explains itself. */
export function Waterfall() {
  const [selected, setSelected] = useState(SLOWEST);
  const request = FIXTURE_REQUESTS[selected];
  return (
    <div className="mt-12 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div>
        <div aria-hidden="true" className="flex text-xs text-muted-foreground">
          <span className="w-28 shrink-0 sm:w-56" />
          <span className="relative h-5 flex-1">
            {TICKS.map((t) => (
              <span key={t} className="absolute border-l pl-1 font-mono" style={{ left: share(t) }}>
                {t}
              </span>
            ))}
          </span>
        </div>
        <ul className="border-t">
          {FIXTURE_REQUESTS.map((r, i) => (
            <li key={`${r.path}-${r.startMs}`} className="border-b">
              <button
                type="button"
                aria-pressed={i === selected}
                onClick={() => setSelected(i)}
                className="flex h-9 w-full items-center text-left text-sm transition-colors hover:bg-muted aria-pressed:bg-accent"
              >
                <span className="w-28 shrink-0 truncate px-2 sm:w-44">{r.path}</span>
                <span
                  className={`hidden w-12 shrink-0 sm:block ${r.failed ? "text-destructive" : "text-muted-foreground"}`}
                >
                  {r.status}
                </span>
                <span className="relative h-full flex-1">
                  <m.span
                    aria-hidden="true"
                    initial={{ scaleX: 0 }}
                    whileInView={{ scaleX: 1 }}
                    viewport={{ once: true, amount: 0.8 }}
                    transition={{
                      delay: r.startMs / 400,
                      duration: Math.max(0.12, r.durationMs / 400),
                      ease: "linear",
                    }}
                    className={`absolute top-1/2 h-2.5 min-w-1 origin-left -translate-y-1/2 ${r.failed ? "bg-destructive" : "bg-network"}`}
                    style={{ left: share(r.startMs), width: share(r.durationMs) }}
                  />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {request && (
        <div aria-live="polite" className="border-t-2 border-t-primary pt-4 lg:mt-5">
          <p className="font-semibold break-all">{request.path}</p>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-sm">
            {[
              ["Type", request.type],
              ["Status", request.status],
              ["Started", `${request.startMs} ms`],
              ["Took", `${request.durationMs} ms`],
              ["Transferred", request.transfer],
            ].map(([term, value]) => (
              <div key={term} className="contents">
                <dt className="text-muted-foreground">{term}</dt>
                <dd className="tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 leading-relaxed">{request.note}</p>
        </div>
      )}
    </div>
  );
}
