import type { Stats } from "@lagball/contracts";

export function median(values: readonly number[]): number {
  if (!values.length) throw new RangeError("median of no values");
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  const high = sorted[middle] as number;
  return sorted.length % 2 ? high : ((sorted[middle - 1] as number) + high) / 2;
}

export function statsOf(values: readonly number[]): Stats | null {
  if (!values.length) return null;
  const center = median(values);
  return {
    runs: values.length,
    median: center,
    min: Math.min(...values),
    max: Math.max(...values),
    mad: median(values.map((v) => Math.abs(v - center))),
    values: [...values],
  };
}
