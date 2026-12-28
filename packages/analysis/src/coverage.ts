// Coverage ranges. Offsets are UTF-16 code units of the source text, not transferred bytes.
export type Range = [number, number];

interface CountedRange {
  readonly startOffset: number;
  readonly endOffset: number;
  readonly count: number;
}

/** Merges overlapping and touching ranges. */
export function union(ranges: readonly Range[]): Range[] {
  const out: Range[] = [];
  for (const [start, end] of ranges.toSorted((a, b) => a[0] - b[0])) {
    if (end <= start) continue;
    const last = out.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

export const covered = (ranges: readonly Range[]) => ranges.reduce((n, [start, end]) => n + end - start, 0);

/**
 * V8 reports nested ranges where the innermost one decides. Sorting outer ranges first and keeping a stack gives
 * each character the count of its innermost range. O(n log n).
 */
export function executedRanges(functions: readonly { readonly ranges: readonly CountedRange[] }[]): Range[] {
  const ranges = functions
    .flatMap((f) => f.ranges)
    .sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  const used: Range[] = [];
  const stack: CountedRange[] = [];
  let at = 0;
  const advance = (to: number) => {
    if (to > at && (stack.at(-1)?.count ?? 0) > 0) used.push([at, to]);
    at = Math.max(at, to);
  };
  for (const range of ranges) {
    while (stack.length && (stack.at(-1) as CountedRange).endOffset <= range.startOffset) {
      advance((stack.at(-1) as CountedRange).endOffset);
      stack.pop();
    }
    advance(range.startOffset);
    stack.push(range);
  }
  while (stack.length) {
    advance((stack.at(-1) as CountedRange).endOffset);
    stack.pop();
  }
  return union(used);
}
