"use client";

import * as m from "motion/react-m";
import { useState } from "react";
import { FIXTURE_COMPARISON, type FixtureMetric } from "@/content/fixture";

const VERDICT = { improved: "text-good", regressed: "text-destructive", unchanged: "text-muted-foreground" } as const;

function Side({
  name,
  metric,
  side,
  scale,
}: {
  name: string;
  metric: FixtureMetric;
  side: "baseline" | "candidate";
  scale: number;
}) {
  const { median, min, max } = metric[side];
  const unit = metric.unit && ` ${metric.unit}`;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-muted-foreground">{name}</span>
        <span className="text-sm text-muted-foreground tabular-nums">
          three runs, {min} to {max}
          {unit}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-4">
        <div className="relative h-7 flex-1 bg-muted" aria-hidden="true">
          <m.div
            className={`absolute inset-y-0 left-0 ${side === "baseline" ? "bg-muted-foreground" : "bg-primary"}`}
            animate={{ width: `${(median / scale) * 100}%` }}
            initial={false}
            transition={{ type: "spring", duration: 0.5, bounce: 0.1 }}
          />
        </div>
        <span className="w-20 text-right text-xl font-semibold tabular-nums">
          {median}
          {unit}
        </span>
      </div>
    </div>
  );
}

export function CompareRuns() {
  const [id, setId] = useState(FIXTURE_COMPARISON[0]?.id);
  const metric = FIXTURE_COMPARISON.find((x) => x.id === id);
  if (!metric) return null;
  const scale = Math.max(metric.baseline.max, metric.candidate.max);
  return (
    <div className="mt-12 grid gap-10 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-16">
      <fieldset>
        <legend className="mb-2 text-sm text-muted-foreground">Metric</legend>
        {FIXTURE_COMPARISON.map((x) => (
          <label
            key={x.id}
            className="flex cursor-pointer items-center justify-between gap-3 border-b py-3 text-muted-foreground transition-colors hover:text-foreground has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring"
          >
            <span>
              <input
                type="radio"
                name="metric"
                className="mr-3 accent-primary"
                checked={x.id === id}
                onChange={() => setId(x.id)}
              />
              {x.label}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="space-y-6">
        <Side name="Baseline" metric={metric} side="baseline" scale={scale} />
        <Side name="Candidate, one script blocked" metric={metric} side="candidate" scale={scale} />
        <p aria-live="polite" className="border-t pt-5 text-lg">
          <strong className={`font-semibold ${VERDICT[metric.verdict]}`}>
            {metric.verdict} {metric.change}
          </strong>
          <span className="text-muted-foreground">. {metric.reason}.</span>
        </p>
      </div>
    </div>
  );
}
