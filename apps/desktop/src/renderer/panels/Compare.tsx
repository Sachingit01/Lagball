import {
  type Comparison,
  METRICS,
  type MetricDelta,
  metricDefinition,
  type Session,
  type Unit,
} from "@lagball/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { Icon } from "../icons.tsx";
import { conditionKey } from "../sessions.ts";
import { useStore } from "../store.ts";
import { bytes, DataTable, ErrorText, Field, Heading, LineChart, ms, Note, Panel, useLoad } from "../ui.tsx";
import { Badge, Stat, Stats, type Tone } from "../viz.tsx";
import { SessionPicker } from "./SessionPicker.tsx";

export function formatUnit(value: number | null | undefined, unit: Unit): string {
  if (value === null || value === undefined) return "n/a";
  if (unit === "ms") return ms(value);
  if (unit === "bytes") return bytes(Math.round(value));
  return unit === "ratio" ? value.toFixed(3) : String(Math.round(value * 100) / 100);
}
const signed = (value: number, unit: Unit) =>
  `${value > 0 ? "+" : value < 0 ? "-" : ""}${formatUnit(Math.abs(value), unit)}`;

const VERDICTS: Record<MetricDelta["verdict"], { tone: Tone; text: string }> = {
  regressed: { tone: "danger", text: "Got worse" },
  improved: { tone: "good", text: "Got better" },
  unchanged: { tone: "muted", text: "No clear change" },
  inconclusive: { tone: "warning", text: "No verdict possible" },
  unavailable: { tone: "muted", text: "Not measured" },
};
const side = (stats: MetricDelta["baseline"], unit: Unit) =>
  stats
    ? `${formatUnit(stats.median, unit)} (${formatUnit(stats.min, unit)} to ${formatUnit(stats.max, unit)}, n=${stats.runs})`
    : "not measured";

function DeltaBar({ relative, tone }: { relative: number | null; tone: Tone }) {
  if (relative === null) return <span className="text-(--muted)">n/a</span>;
  const share = Math.min(1, Math.abs(relative)) * 40;
  return (
    <span className="flex items-center gap-2">
      <svg width="82" height="10" aria-hidden="true">
        <line x1="41" y1="0" x2="41" y2="10" stroke="var(--edge)" />
        <rect x={relative < 0 ? 41 - share : 41} y="2" width={share} height="6" rx="2" fill={`var(--${tone})`} />
      </svg>
      {(relative * 100).toFixed(1)}%
    </span>
  );
}

function Result({ comparison }: { comparison: Comparison }) {
  const [only, setOnly] = useState(false);
  const { mismatches, metrics, resources, functions, warnings, intended } = comparison;
  const decided = metrics.filter((m) => !only || m.verdict === "improved" || m.verdict === "regressed");
  return (
    <>
      {warnings.map((w) => (
        <p key={w} role="alert" className="m-0 flex items-start gap-2 px-4 pt-3 text-(--warning)">
          <Icon name="warning" />
          {w}
        </p>
      ))}
      {intended && <Note>Experiment: only "{intended}" was changed on purpose.</Note>}
      {mismatches.length > 0 && (
        <DataTable
          label="Conditions that differ"
          heads={["Condition", "Baseline", "Candidate"]}
          rows={mismatches.map((m) => ({ key: m.key, cells: [m.key, m.baseline, m.candidate] }))}
        />
      )}
      <Stats>
        {(["regressed", "improved", "unchanged", "inconclusive"] as const).map((verdict) => {
          const found = metrics.filter((m) => m.verdict === verdict);
          return (
            <Stat
              key={verdict}
              label={VERDICTS[verdict].text}
              value={found.length}
              tone={found.length && verdict !== "unchanged" ? VERDICTS[verdict].tone : undefined}
              hint={
                found
                  .slice(0, 3)
                  .map((m) => m.label)
                  .join(", ") || "No metric"
              }
            />
          );
        })}
      </Stats>
      <Heading>Metrics (median, range, runs)</Heading>
      <label className="flex items-center gap-2 px-4 py-1">
        <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />
        Only improved or regressed
      </label>
      <DataTable
        label="Metric comparison"
        heads={["Metric", "Baseline", "Candidate", "Change", "Relative", "Verdict", "Why"]}
        empty="No metric matches."
        rows={decided.map((m) => ({
          key: m.name,
          cells: [
            `${m.label}${m.basis === "modelled" ? " (modelled)" : ""}`,
            side(m.baseline, m.unit),
            side(m.candidate, m.unit),
            m.absolute === null ? "n/a" : signed(m.absolute, m.unit),
            <DeltaBar key="bar" relative={m.relative} tone={VERDICTS[m.verdict].tone} />,
            <Badge key="verdict" tone={VERDICTS[m.verdict].tone}>
              {m.verdict}
            </Badge>,
            m.reason,
          ],
        }))}
      />
      <Heading>Resources that changed ({resources.length})</Heading>
      <DataTable
        label="Resource changes"
        heads={["Resource", "Type", "Change", "Decoded", "Transferred", "Duration", "Cache"]}
        empty="No resource was added, removed or changed."
        rows={resources.map((r) => {
          const pair = (key: "decodedBytes" | "transferBytes") =>
            `${bytes(r.baseline?.[key])} → ${bytes(r.candidate?.[key])}`;
          return {
            key: r.url,
            cells: [
              <span key="url" className="mono break-all">
                {r.url}
              </span>,
              r.type,
              r.change,
              pair("decodedBytes"),
              pair("transferBytes"),
              `${ms(r.baseline?.durationMs)} → ${ms(r.candidate?.durationMs)}`,
              `${r.baseline?.cache ?? "network"} → ${r.candidate?.cache ?? "network"}`,
            ],
          };
        })}
      />
      {functions.length > 0 && (
        <>
          <Heading>Functions whose sampled self time changed</Heading>
          <DataTable
            label="Function changes"
            heads={["Function", "File", "Baseline", "Candidate"]}
            rows={functions.map((f) => ({
              key: `${f.name} ${f.url}`,
              cells: [
                f.name,
                <span key="url" className="mono break-all">
                  {f.url}
                </span>,
                ms(f.baselineMs),
                ms(f.candidateMs),
              ],
            }))}
          />
        </>
      )}
    </>
  );
}

function Trend({ sessions }: { sessions: readonly Session[] }) {
  const { projectId, sessionId } = useStore();
  const [metric, setMetric] = useState("LCP");
  const { data, error } = useLoad(`metrics ${projectId} ${sessions.map((s) => s.updatedAt).join()}`, async () =>
    projectId ? call("metrics.list", { projectId }) : [],
  );
  const reference = sessions.find((s) => s.id === sessionId);
  const key = reference && conditionKey(reference);
  const values = new Map(data?.filter((m) => m.name === metric).map((m) => [m.sessionId, m.value]));
  const points = sessions
    .filter((s) => key && conditionKey(s) === key && values.has(s.id))
    .map((s) => ({ x: Date.parse(s.createdAt), y: values.get(s.id) as number }))
    .sort((a, b) => a.x - b.x);
  const names = [...new Set([...Object.keys(METRICS), ...(data ?? []).map((m) => m.name)])];
  return (
    <>
      <Heading>History of sessions with the same settings as the selected one</Heading>
      <div className="px-4">
        <Field label="Metric">
          <select className="max-w-[320px]" value={metric} onChange={(e) => setMetric(e.target.value)}>
            {names.map((name) => (
              <option key={name} value={name}>
                {metricDefinition(name).label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {error && <ErrorText>{error}</ErrorText>}
      {points.length > 1 ? (
        <LineChart
          label={`${metricDefinition(metric).label} over ${points.length} sessions`}
          points={points}
          format={(v) => formatUnit(v, metricDefinition(metric).unit)}
        />
      ) : (
        <Note>At least two sessions with this metric and equal settings are needed for a trend.</Note>
      )}
    </>
  );
}

export function Compare() {
  const { baselineIds, candidateIds, sessions } = useStore();
  const ready = baselineIds.length > 0 && candidateIds.length > 0;
  const { data, error } = useLoad(`${baselineIds}|${candidateIds}`, async () =>
    ready ? call("comparisons.create", { baselineIds: [...baselineIds], candidateIds: [...candidateIds] }) : null,
  );
  return (
    <Panel view="compare">
      <SessionPicker />
      {error && <ErrorText>{error}</ErrorText>}
      {!ready && <Note>Tick at least one baseline and one candidate. Three or more on each side allow a verdict.</Note>}
      {data && <Result comparison={data} />}
      <Trend sessions={sessions} />
    </Panel>
  );
}
