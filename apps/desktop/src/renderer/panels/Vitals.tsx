// The five Web Vitals of one recording: how good they are, and which part of the time to work on.
import { VITAL_PARTS } from "@lagball/analysis";
import { VITAL_NAMES, type Vital, type VitalName } from "@lagball/contracts";
import { ms } from "../ui.tsx";
import { Badge, Breakdown, DATA_TOKENS, Gauge, type Tone } from "../viz.tsx";

interface About {
  readonly name: string;
  readonly question: string;
  /** web.dev field guidance, shown as reference only for lab values. */
  readonly good: number;
  readonly poor: number;
}
const ABOUT: Record<VitalName, About> = {
  TTFB: { name: "Server response", question: "How soon does the server answer?", good: 800, poor: 1800 },
  FCP: { name: "First content", question: "When does anything appear?", good: 1800, poor: 3000 },
  LCP: { name: "Main content", question: "When is the largest element visible?", good: 2500, poor: 4000 },
  CLS: { name: "Visual stability", question: "How much does the page jump?", good: 0.1, poor: 0.25 },
  INP: { name: "Response to input", question: "How long until a click shows?", good: 200, poor: 500 },
};
const RATING: Record<Vital["rating"], { tone: Tone; text: string }> = {
  good: { tone: "good", text: "Good" },
  "needs-improvement": { tone: "warning", text: "Needs work" },
  poor: { tone: "danger", text: "Poor" },
};
export const vitalText = (name: VitalName, value: number) => (name === "CLS" ? value.toFixed(3) : ms(value));
export const vitalTone = (vital: Vital): Tone => RATING[vital.rating].tone;

export function VitalCards({ vitals }: { vitals: ReadonlyMap<string, Vital> }) {
  return (
    <ul
      className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2.5 p-0"
      aria-label="Web Vitals"
    >
      {VITAL_NAMES.map((name) => {
        const vital = vitals.get(name);
        const about = ABOUT[name];
        return (
          <li key={name} className="card px-3.5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <strong>{name}</strong>
              {vital && <Badge tone={vitalTone(vital)}>{RATING[vital.rating].text}</Badge>}
            </div>
            <div title={about.question} className="text-[12px] text-(--muted)">
              {about.name}
            </div>
            <div className={`figure mt-1.5 leading-8 ${vital ? "text-[22px]" : "text-[14px] text-(--muted)"}`}>
              {vital ? vitalText(name, vital.value) : name === "INP" ? "no interaction" : "not observed"}
            </div>
            <Gauge
              value={vital?.value ?? null}
              good={about.good}
              poor={about.poor}
              format={(v) => (name === "CLS" ? String(v) : v >= 1000 ? `${v / 1000} s` : `${v} ms`)}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** Which element or place a vital is about. */
const TARGETS: Partial<Record<VitalName, readonly string[]>> = {
  LCP: ["target", "element", "url"],
  INP: ["interactionTarget", "interactionType"],
  CLS: ["largestShiftTarget"],
};

/** The parts of one vital as a picture, the part to work on first, and the raw values on request. */
export function VitalParts({ vital }: { vital: Vital }) {
  const { name, attribution } = vital;
  const known = (VITAL_PARTS[name] ?? []).flatMap(([key, label, advice], i) => {
    const value = attribution[key];
    return typeof value === "number" ? [{ label, advice, value, token: DATA_TOKENS[i] ?? "muted" }] : [];
  });
  const largest = known.reduce<(typeof known)[number] | null>((a, b) => (!a || b.value > a.value ? b : a), null);
  const about = (TARGETS[name] ?? []).flatMap((key) => {
    const value = attribution[key];
    return typeof value === "string" && value ? [value] : [];
  });
  return (
    <div className="flex flex-col gap-2.5">
      {known.length > 0 && <Breakdown label={`Parts of ${name}`} parts={known} format={ms} />}
      {largest && largest.value > 0 && vital.rating !== "good" && (
        <p className="m-0">
          <strong>Start with {largest.label.toLowerCase()}.</strong> {largest.advice}
        </p>
      )}
      {about.length > 0 && (
        <p className="m-0 min-w-0">
          <span className="text-(--muted)">
            {name === "LCP" ? "Largest element" : name === "INP" ? "Slowest interaction" : "Moved most"}:{" "}
          </span>
          <span className="mono break-all">{about.join(", ")}</span>
        </p>
      )}
      <details>
        <summary>{name} attribution as recorded</summary>
        <dl className="mono mt-2 mb-0 grid grid-cols-[max-content_1fr] gap-x-4">
          {Object.entries(attribution).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-(--muted)">{k}</dt>
              <dd className="m-0 break-all">{typeof v === "number" ? v.toFixed(3) : v}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
