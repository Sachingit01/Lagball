// Small pictures of measured values. Each one carries its value as text too, so color is never the only sign.
import { type ReactNode, useId } from "react";
import { Icon, type IconName } from "./icons.tsx";
import { keyed, ms } from "./ui.tsx";

export type Tone = "good" | "warning" | "danger" | "accent" | "muted" | "network";
/** Colors for parts of a whole, in a fixed order in which neighbors stay apart for color-blind readers. */
export type DataToken = "network" | "memory" | "scripting" | "rendering" | "paint" | "muted";
export const DATA_TOKENS: readonly DataToken[] = ["network", "memory", "scripting", "rendering", "paint", "muted"];

/** Colors by type of request, the same in every view. */
export const TYPE_TOKENS: Readonly<Record<string, DataToken>> = {
  Document: "network",
  Font: "memory",
  Script: "scripting",
  Stylesheet: "rendering",
  Image: "paint",
};
export const tokenOf = (type: string): DataToken => TYPE_TOKENS[type] ?? "muted";

const TONE_ICON: Record<Tone, IconName> = {
  good: "good",
  warning: "warning",
  danger: "critical",
  accent: "live",
  muted: "info",
  network: "info",
};

export function Badge({ tone, icon = true, children }: { tone: Tone; icon?: boolean; children: ReactNode }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-px text-[12px] font-medium whitespace-nowrap"
      // The text leans towards the text color: the pure tone misses 4.5 to 1 on its own tint over raised surfaces.
      style={{
        color: `color-mix(in oklab, var(--${tone}) 80%, var(--text))`,
        background: `color-mix(in oklab, var(--${tone}) 13%, transparent)`,
      }}
    >
      {icon && <Icon name={TONE_ICON[tone]} size={13} />}
      {children}
    </span>
  );
}

export function Card({
  title,
  hint,
  actions,
  children,
  className = "",
}: {
  title?: ReactNode;
  hint?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`card min-w-0 p-4 ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="title m-0 text-[14px]">{title}</h3>
            {hint && <p className="m-0 text-(--muted)">{hint}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

/** One number that matters, with its name. */
export function Stat({
  label,
  value,
  hint,
  tone,
  children,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone | undefined;
  children?: ReactNode;
}) {
  return (
    <div className="card min-w-[132px] flex-1 px-3.5 py-2.5">
      <div className="text-[12px] text-(--muted)">{label}</div>
      <div className="figure text-[19px] leading-7" style={tone ? { color: `var(--${tone})` } : undefined}>
        {value}
      </div>
      {hint && <div className="text-[12px] text-(--muted)">{hint}</div>}
      {children}
    </div>
  );
}
export const Stats = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap gap-2.5 px-4 pt-4">{children}</div>
);

/** The limits that Lighthouse uses for its scores. */
export const scoreTone = (score: number | null): Tone =>
  score === null ? "muted" : score >= 90 ? "good" : score >= 50 ? "warning" : "danger";

export function Ring({
  share,
  tone,
  size = 64,
  children,
}: {
  share: number;
  tone: Tone;
  size?: number;
  children: ReactNode;
}) {
  const width = size / 11;
  const radius = (size - width) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg aria-hidden="true" width={size} height={size} className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--line)" strokeWidth={width} />
        <circle
          className="ring-value"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`var(--${tone})`}
          strokeWidth={width}
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - Math.max(0, Math.min(1, share)))}
          opacity={share > 0 ? 1 : 0}
        />
      </svg>
      <span className="figure" style={{ fontSize: size / 3.4 }}>
        {children}
      </span>
    </span>
  );
}

/** Where a value lies between good and poor. The scale ends at one and a half times the poor limit, or at the value. */
export function Gauge({
  value,
  good,
  poor,
  format,
}: {
  value: number | null;
  good: number;
  poor: number;
  format: (value: number) => string;
}) {
  const end = Math.max(poor * 1.5, (value ?? 0) * 1.05);
  const at = (v: number) => `${(v / end) * 100}%`;
  return (
    <div aria-hidden="true" className="pt-1.5">
      <div className="relative flex h-1.5 gap-0.5">
        {(
          [
            [good, "good"],
            [poor - good, "warning"],
            [end - poor, "danger"],
          ] as const
        ).map(([size, tone]) => (
          <span
            key={tone}
            className="rounded-full opacity-45"
            style={{ width: at(size), background: `var(--${tone})` }}
          />
        ))}
        {value !== null && (
          <span
            className="absolute top-1/2 size-3 -translate-1/2 rounded-full border-2 border-(--surface) bg-(--text)"
            style={{ left: at(value) }}
          />
        )}
      </div>
      <div className="relative h-4 text-[11px] text-(--muted)">
        <span className="absolute -translate-x-1/2" style={{ left: at(good) }}>
          {format(good)}
        </span>
        <span className="absolute -translate-x-1/2" style={{ left: at(poor) }}>
          {format(poor)}
        </span>
      </div>
    </div>
  );
}

export interface Part {
  readonly label: string;
  readonly value: number;
  readonly token: DataToken;
}
/** Parts of a whole: one bar, and a list that names every part with its value and share. */
export function Breakdown({
  label,
  parts,
  format,
}: {
  label: string;
  parts: readonly Part[];
  format: (value: number) => string;
}) {
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  const share = (p: Part) => (total ? p.value / total : 0);
  return (
    <div>
      <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-[4px]">
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <span
              key={p.label}
              title={`${p.label}: ${format(p.value)}`}
              className="min-w-0.5"
              style={{ width: `${share(p) * 100}%`, background: `var(--${p.token})` }}
            />
          ))}
      </div>
      <ul
        aria-label={label}
        className="m-0 mt-2 grid list-none grid-cols-[repeat(auto-fill,minmax(215px,1fr))] gap-x-5 gap-y-1 p-0"
      >
        {parts.map((p) => (
          <li key={p.label} className="flex items-baseline gap-2">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-[2px]"
              style={{ background: `var(--${p.token})` }}
            />
            <span className="truncate">{p.label}</span>
            <span className="ml-auto whitespace-nowrap text-(--muted)">
              {format(p.value)} {total > 0 && `(${Math.round(share(p) * 100)}%)`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A bar behind a number in a table, so that the largest rows are found without reading. */
export function Bar({
  value,
  max,
  children,
  token = "network",
  className = "w-20",
}: {
  value: number;
  max: number;
  children: ReactNode;
  token?: DataToken | Tone;
  className?: string;
}) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className={`h-1.5 shrink-0 overflow-hidden rounded-full bg-(--line) ${className}`}>
        <span
          className="block h-full rounded-full"
          style={{
            width: `${max > 0 ? Math.min(1, Math.max(0, value / max)) * 100 : 0}%`,
            background: `var(--${token})`,
          }}
        />
      </span>
      <span className="whitespace-nowrap">{children}</span>
    </span>
  );
}

export function Spark({
  points,
  label,
  token = "accent",
  height = 34,
}: {
  points: readonly number[];
  label: string;
  token?: DataToken | Tone;
  height?: number;
}) {
  if (points.length < 2) return null;
  const low = Math.min(...points);
  const span = Math.max(...points) - low || 1;
  const xy = points.map(
    (v, i) => `${(i / (points.length - 1)) * 100},${height - 3 - ((v - low) / span) * (height - 6)}`,
  );
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      className="block w-full"
      style={{ height }}
    >
      <polygon points={`0,${height} ${xy.join(" ")} 100,${height}`} fill={`var(--${token})`} opacity="0.1" />
      <polyline
        points={xy.join(" ")}
        fill="none"
        stroke={`var(--${token})`}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const CELLS = 60;
/** Main thread time beyond the 50 ms budget over the recording. Every cell covers the same length of time. */
export function BusyStrip({
  tasks,
  endMs,
  onPick,
}: {
  tasks: readonly { readonly startMs: number; readonly durationMs: number }[];
  endMs: number;
  onPick: (range: [number, number]) => void;
}) {
  const size = Math.max(endMs, 1) / CELLS;
  const cells = Array.from({ length: CELLS }, (_, i) => {
    const from = i * size;
    const busy = tasks.reduce(
      (sum, t) => sum + Math.max(0, Math.min(from + size, t.startMs + t.durationMs) - Math.max(from, t.startMs)),
      0,
    );
    return { from, busy, share: Math.min(1, busy / size) };
  });
  const worst = cells.reduce((a, b) => (b.busy > a.busy ? b : a));
  return (
    <div>
      <div className="flex h-8 gap-px" aria-hidden="true">
        {cells.map((c) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: the button below and the timeline do the same by keyboard
          // biome-ignore lint/a11y/useKeyWithClickEvents: the button below and the timeline do the same by keyboard
          <span
            key={c.from}
            title={`${ms(c.from)} to ${ms(c.from + size)}: ${ms(c.busy)} in long tasks`}
            className={`flex-1 rounded-[2px] ${c.busy ? "cursor-pointer" : ""}`}
            style={{
              background: c.busy
                ? `color-mix(in oklab, var(--danger) ${30 + c.share * 70}%, var(--line))`
                : "var(--line)",
            }}
            onClick={() => c.busy && onPick([c.from, c.from + size])}
          />
        ))}
      </div>
      <div className="mt-1 flex items-center justify-between text-[12px] text-(--muted)">
        <span>0</span>
        {worst.busy > 0 ? (
          <button type="button" className="link" onClick={() => onPick([worst.from, worst.from + size])}>
            Busiest: {ms(worst.from)} to {ms(worst.from + size)}
          </button>
        ) : (
          <span>No long task</span>
        )}
        <span>{ms(endMs)}</span>
      </div>
    </div>
  );
}

/** Buttons of which one is on. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, ReactNode])[];
  onChange: (next: T) => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields
    <div role="group" aria-label={label} className="segmented">
      {options.map(([id, text]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Options that need a sentence each, of which one is chosen. */
export function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { readonly id: T; readonly title: string; readonly text: string; readonly icon: IconName }[];
  onChange: (next: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-1.5 p-0 text-(--muted)">{label}</legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(270px,1fr))] gap-2.5">
        {options.map((o) => (
          <label key={o.id} className="choice">
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={o.id === value}
              onChange={() => onChange(o.id)}
            />
            <span className="mt-0.5 text-(--accent)">
              <Icon name={o.icon} />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold">{o.title}</span>
              <span className="text-(--muted)">{o.text}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** What the colors of a chart stand for. */
export const Legend = ({ items }: { items: readonly (readonly [string, string])[] }) => (
  <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[12px] text-(--muted)">
    {keyed(items, ([name]) => name).map(({ key, item: [name, token] }) => (
      <li key={key} className="flex items-center gap-1.5">
        <span aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: `var(--${token})` }} />
        {name}
      </li>
    ))}
  </ul>
);
