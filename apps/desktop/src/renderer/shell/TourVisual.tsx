// One small moving picture for each step of the tour. They show what happens and carry no numbers,
// so that nothing in them can be read as a measurement. The text of the step says the same in words.
import type { ReactNode } from "react";

export type VisualKind =
  "address" | "record" | "audit" | "inspect" | "overview" | "measure" | "diagnose" | "deep" | "verify" | "search";

/** Staggers the parts of one picture. */
const after = (seconds: number) => ({ animationDelay: `${seconds}s` });
const fill = (token: string) => ({ fill: `var(--${token})` });

const Box = ({ x, y, w, h, token = "raised" }: { x: number; y: number; w: number; h: number; token?: string }) => (
  <rect x={x} y={y} width={w} height={h} rx="4" style={fill(token)} />
);

const BARS = [
  [8, 70, "network"],
  [28, 120, "scripting"],
  [60, 90, "rendering"],
  [110, 150, "paint"],
  [170, 110, "memory"],
] as const;

const OVERVIEW = [
  [16, "good"],
  [90, "warning"],
  [164, "good"],
  [238, "danger"],
] as const;

const SCENES: Record<VisualKind, ReactNode> = {
  address: (
    <>
      <rect x="24" y="30" width="272" height="36" rx="10" className="tv-frame" />
      <circle cx="44" cy="48" r="5" style={fill("good")} />
      <g className="tv-type">
        <Box x={58} y={44} w={120} h={8} token="muted" />
        <Box x={184} y={44} w={56} h={8} token="accent" />
      </g>
      <rect x="248" y="40" width="2" height="16" className="tv-blink" style={fill("text")} />
    </>
  ),
  record: (
    <>
      <circle cx="34" cy="48" r="16" className="tv-ripple" style={fill("danger")} />
      <circle cx="34" cy="48" r="10" style={fill("danger")} />
      <path
        d="M68 62 H104 L118 30 L134 72 L150 48 H188 L202 20 L220 70 L234 56 H304"
        pathLength="1"
        className="tv-draw"
      />
    </>
  ),
  audit: (
    <>
      {[52, 124, 196, 268].map((x, i) => (
        <g key={x}>
          <circle cx={x} cy="48" r="24" className="tv-track" />
          <circle cx={x} cy="48" r="24" pathLength="1" className="tv-ring" style={after(i * 0.2)} />
          <path
            d={`M${x - 8} 48 l6 6 l11 -12`}
            pathLength="1"
            className="tv-ring tv-tick"
            style={after(0.5 + i * 0.2)}
          />
        </g>
      ))}
    </>
  ),
  inspect: (
    <>
      <rect x="16" y="8" width="150" height="80" rx="8" className="tv-frame" />
      <Box x={28} y={20} w={126} h={14} />
      <Box x={28} y={42} w={60} h={34} />
      <Box x={94} y={42} w={60} h={34} />
      <rect x="26" y="18" width="130" height="18" rx="5" className="tv-pick" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} className="tv-pop" style={after(i * 0.25)}>
          <Box x={182 + (i % 3) * 12} y={16 + i * 15} w={90 - (i % 2) * 28} h={6} token={i % 2 ? "muted" : "accent"} />
        </g>
      ))}
    </>
  ),
  overview: (
    <>
      {OVERVIEW.map(([x, token], i) => (
        <g key={x} className="tv-pop" style={after(i * 0.15)}>
          <rect x={x} y="10" width="66" height="34" rx="8" className="tv-frame" />
          <Box x={x + 10} y={18} w={24} h={5} token="muted" />
          <Box x={x + 10} y={30} w={44} h={6} token={token} />
        </g>
      ))}
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x="16"
          y={54 + i * 13}
          width={288 - i * 70}
          height="7"
          rx="3.5"
          className="tv-grow"
          style={{ ...fill("accent"), ...after(0.6 + i * 0.15), opacity: 1 - i * 0.25 }}
        />
      ))}
    </>
  ),
  measure: (
    <>
      {[0, 1, 2].map((i) => (
        <g key={i} className="tv-pop" style={after(i * 0.4)}>
          <rect x="40" y={8 + i * 29} width="240" height="22" rx="7" className="tv-frame" />
          <circle cx="56" cy={19 + i * 29} r="4" style={fill(i ? "muted" : "danger")} />
          <Box x={70} y={16 + i * 29} w={110 - i * 22} h={6} token="muted" />
          <Box x={232} y={16 + i * 29} w={34} h={6} token="good" />
        </g>
      ))}
    </>
  ),
  diagnose: (
    <>
      {BARS.map(([x, w, token], i) => (
        <rect
          key={token}
          x={x + 16}
          y={8 + i * 17}
          width={w}
          height="10"
          rx="3"
          className="tv-grow"
          style={{ ...fill(token), ...after(i * 0.18) }}
        />
      ))}
      <g className="tv-pop" style={after(1)}>
        <path d="M284 30 l18 32 h-36z" style={fill("warning")} />
        <path d="M284 42 v9 M284 55.5 v1" className="tv-mark" />
      </g>
    </>
  ),
  deep: (
    <>
      {[
        [16, 288],
        [16, 180],
        [204, 100],
        [34, 92],
        [134, 50],
        [216, 62],
        [44, 44],
      ].map(([x = 0, w = 0], i) => (
        <rect
          key={`${x}${w}`}
          x={x}
          y={[76, 60, 60, 44, 44, 44, 28][i]}
          width={w}
          height="13"
          rx="3"
          className="tv-rise"
          style={{ ...fill(i % 2 ? "rendering" : "scripting"), ...after(i * 0.12) }}
        />
      ))}
    </>
  ),
  verify: (
    <>
      <rect x="86" y="14" width="44" height="72" rx="6" className="tv-rise" style={fill("muted")} />
      <rect
        x="160"
        y="46"
        width="44"
        height="40"
        rx="6"
        className="tv-rise"
        style={{ ...fill("good"), ...after(0.4) }}
      />
      <path d="M232 46 l12 12 l24 -26" pathLength="1" className="tv-ring tv-done" style={after(0.9)} />
      <path d="M60 87 H290" className="tv-track" />
    </>
  ),
  search: (
    <>
      <rect x="60" y="6" width="200" height="26" rx="8" className="tv-frame" />
      <circle cx="76" cy="19" r="5" className="tv-mark tv-lens" />
      <g className="tv-type">
        <Box x={90} y={16} w={70} h={6} token="text" />
      </g>
      {[0, 1, 2].map((i) => (
        <Box key={i} x={60} y={40 + i * 18} w={200} h={14} />
      ))}
      <rect x="60" y="40" width="200" height="14" rx="4" className="tv-step" />
    </>
  ),
};

export function TourVisual({ kind }: { kind: VisualKind }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 96"
      className="tour-visual mt-3 w-full rounded-xl border border-(--line) bg-(--base)"
    >
      {SCENES[kind]}
    </svg>
  );
}
