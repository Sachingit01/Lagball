export interface Tile {
  readonly name: string;
  readonly bytes: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Splits the list into two halves of similar size along the longer side, again and again. O(n log n) typically. */
export function treemap(
  items: readonly { readonly name: string; readonly bytes: number }[],
  width: number,
  height: number,
  x = 0,
  y = 0,
): Tile[] {
  const list = items.filter((i) => i.bytes > 0);
  const [first] = list;
  if (!first) return [];
  if (list.length === 1) return [{ name: first.name, bytes: first.bytes, x, y, width, height }];
  const total = list.reduce((n, i) => n + i.bytes, 0);
  let left = 0;
  let cut = 0;
  while (cut < list.length - 1 && (cut === 0 || left < total / 2)) left += (list[cut++] as { bytes: number }).bytes;
  const share = left / total;
  const [a, b] = [list.slice(0, cut), list.slice(cut)];
  return width >= height
    ? [...treemap(a, width * share, height, x, y), ...treemap(b, width * (1 - share), height, x + width * share, y)]
    : [...treemap(a, width, height * share, x, y), ...treemap(b, width, height * (1 - share), x, y + height * share)];
}
