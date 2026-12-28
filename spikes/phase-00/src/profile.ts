// The fields of CDP Profiler.Profile used here. Playwright does not export its protocol types.
export interface CpuProfile {
  readonly nodes: readonly { readonly id: number; readonly callFrame: { readonly functionName: string } }[];
  readonly startTime: number;
  readonly endTime: number;
  readonly samples?: readonly number[];
  readonly timeDeltas?: readonly number[];
}

// Sampled self time per function, in microseconds. O(n log n) in sample count.
export function selfTimeByFunction(profile: CpuProfile): Map<string, number> {
  const { samples = [], timeDeltas = [] } = profile;
  if (samples.length !== timeDeltas.length) throw new Error("samples/timeDeltas length mismatch");
  const names = new Map(profile.nodes.map((n) => [n.id, n.callFrame.functionName || "(anonymous)"]));

  // V8 can emit negative deltas, so order by absolute timestamp before weighting.
  let at = profile.startTime;
  const timed = samples.map((id, i) => ({ id, at: (at += timeDeltas[i] ?? 0) }));
  timed.sort((a, b) => a.at - b.at);

  const totals = new Map<string, number>();
  timed.forEach((sample, i) => {
    const name = names.get(sample.id);
    if (name === undefined) throw new Error(`sample references unknown node ${sample.id}`);
    const duration = (timed[i + 1]?.at ?? profile.endTime) - sample.at;
    totals.set(name, (totals.get(name) ?? 0) + Math.max(0, duration));
  });
  return totals;
}
