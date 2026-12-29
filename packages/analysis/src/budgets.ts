import { type Budget, type BudgetResult, better, metricDefinition, type Unit } from "@lagball/contracts";
import type { Run } from "./compare.ts";
import { statsOf } from "./stats.ts";

function measure(budget: Budget, run: Run): number | null {
  if (budget.metric !== "resource-bytes" && budget.metric !== "resource-count") {
    return run.metrics.find((m) => m.name === budget.metric)?.value ?? null;
  }
  // Without any request the page was not captured, which is not the same as zero bytes.
  if (!run.requests.length) return null;
  const scoped = run.requests.filter(
    (r) =>
      (!budget.resourceType || r.type === budget.resourceType) &&
      (!budget.urlContains || r.url.includes(budget.urlContains)),
  );
  return budget.metric === "resource-count" ? scoped.length : scoped.reduce((n, r) => n + (r.decodedBytes ?? 0), 0);
}

const unitOf = (metric: string): Unit =>
  metric === "resource-bytes" ? "bytes" : metric === "resource-count" ? "count" : metricDefinition(metric).unit;

export function evaluateBudgets(
  budgets: readonly Budget[],
  runs: readonly Run[],
  baseline: readonly Run[],
): BudgetResult[] {
  return budgets.map((budget) => {
    const measured = (list: readonly Run[]) => list.map((r) => measure(budget, r)).filter((v) => v !== null);
    const stats = statsOf(measured(runs));
    const base = budget.kind === "relative" ? statsOf(measured(baseline)) : null;
    const { id: _, projectId: __, ...fields } = budget;
    const result = (outcome: BudgetResult["outcome"], detail: string): BudgetResult => ({
      budget: fields,
      outcome,
      actual: stats?.median ?? null,
      unit: unitOf(budget.metric),
      runs: stats?.runs ?? 0,
      detail,
    });
    const missing = (why: string) => result(budget.missing === "fail" ? "fail" : "incomplete", why);

    if (!stats) return missing("Not measured in these sessions");
    if (stats.runs < runs.length) return missing(`Measured in ${stats.runs} of ${runs.length} sessions only`);
    if (runs.some((r) => r.partial)) return missing("At least one session is a partial recording");
    if (budget.kind === "relative" && !base) return missing("No baseline to compare with");
    if (base && base.median === 0) return missing("The baseline is zero, so a relative change is undefined");

    const lower = better(budget.metric) === "lower";
    // For relative budgets `amount` is the harmful share of change, whichever direction is better.
    const amount = base ? ((stats.median - base.median) / Math.abs(base.median)) * (lower ? 1 : -1) : stats.median;
    const beyond = (limit: number) => (lower || base ? amount > limit : amount < limit);
    const text = base ? `${(amount * 100).toFixed(1)}% worse than the baseline median` : "Median of the runs";
    if (beyond(budget.fail)) return result("fail", text);
    return beyond(budget.warn) ? result("warn", text) : result("pass", text);
  });
}
