"use client";

import { useState } from "react";
import { FIXTURE_COMPARISON } from "@/content/fixture";

const lcp = FIXTURE_COMPARISON.find((metric) => metric.id === "lcp");
const SIDES = [
  ["Baseline", lcp?.baseline.median ?? 0],
  ["Candidate", lcp?.candidate.median ?? 0],
] as const;

/** The rule of the application: a median above the failure limit fails, and the command line answers with 2. */
export function BudgetGate() {
  const [limit, setLimit] = useState(150);
  return (
    <div>
      <label htmlFor="limit" className="flex items-baseline justify-between gap-4">
        <span>LCP must not be above</span>
        <output htmlFor="limit" className="text-2xl font-semibold tabular-nums">
          {limit} ms
        </output>
      </label>
      <input
        id="limit"
        type="range"
        min={20}
        max={300}
        step={5}
        value={limit}
        onChange={(event) => setLimit(Number(event.target.value))}
        className="mt-3 h-6 w-full cursor-pointer accent-primary"
      />
      <dl aria-live="polite" className="mt-4 border-t">
        {SIDES.map(([name, median]) => {
          const failed = median > limit;
          return (
            <div key={name} className="flex items-baseline justify-between gap-4 border-b py-3">
              <dt>
                {name}, median {median} ms
              </dt>
              <dd className={failed ? "text-destructive" : "text-good"}>
                {failed ? "fail" : "pass"}, exit code {failed ? 2 : 0}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
