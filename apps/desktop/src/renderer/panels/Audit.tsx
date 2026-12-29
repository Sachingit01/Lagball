import { isFailedAudit } from "@lagball/analysis";
import type { AuditSummary, AuditThrottling, Opportunity } from "@lagball/contracts";
import { useState } from "react";
import { runAudit } from "../actions.ts";
import { call, saveText } from "../api.ts";
import { Icon } from "../icons.tsx";
import { FixWithAi } from "../shell/AiFix.tsx";
import { useStore } from "../store.ts";
import { bytes, DataTable, ErrorText, Field, keyed, ms, Panel, SessionData } from "../ui.tsx";
import { Badge, Bar, Card, Ring, Segmented, scoreTone, type Tone } from "../viz.tsx";

const score = (value: number | null) => (value === null ? "n/a" : String(Math.round(value * 100)));

type Method = AuditThrottling["method"];
const METHODS: Record<Method, { label: string; note: string }> = {
  simulate: { label: "Simulated", note: "model estimates" },
  devtools: { label: "Applied by Chrome", note: "measured under applied throttling" },
  provided: { label: "None", note: "measured on this computer and connection" },
};
/** The slow 4G phone that Lighthouse assumes, as a start for own values. */
const CUSTOM = { latencyMs: 150, downloadKbps: 1600, uploadKbps: 750, cpuSlowdown: 4 };
const FIELDS = [
  ["latencyMs", "Latency (ms)", 0, 5000],
  ["downloadKbps", "Download (kbps)", 1, 1_000_000],
  ["uploadKbps", "Upload (kbps)", 1, 1_000_000],
  ["cpuSlowdown", "CPU slowdown", 1, 20],
] as const;

/** Time for the metrics comes first, because it is what a visitor notices. Bytes only break ties. */
const weightOf = (o: Opportunity | undefined) =>
  o ? Math.max(0, o.savingsMs ?? 0, ...Object.values(o.metrics)) + (o.savingsBytes ?? 0) / 1e9 : 0;
function savingsText(o: Opportunity | undefined): string {
  if (!o) return "";
  return [
    ...Object.entries(o.metrics).map(([name, value]) => `${name} ${name === "CLS" ? value.toFixed(3) : ms(value)}`),
    ...(o.savingsBytes ? [bytes(Math.round(o.savingsBytes))] : []),
  ].join(", ");
}

function Throttling({ value, onChange }: { value: AuditThrottling; onChange: (next: AuditThrottling) => void }) {
  return (
    <div className="flex flex-wrap items-end gap-3 border-b border-(--line) px-4 py-2.5">
      <Field label="Throttling">
        <select
          value={value.method}
          onChange={(e) => {
            const method = e.target.value as Method;
            onChange({ method, custom: method === "provided" ? null : value.custom });
          }}
        >
          {Object.entries(METHODS).map(([id, { label }]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {value.method !== "provided" && (
        <label className="flex min-h-[30px] items-center gap-2">
          <input
            type="checkbox"
            checked={value.custom !== null}
            onChange={(e) => onChange({ ...value, custom: e.target.checked ? CUSTOM : null })}
          />
          Own values
        </label>
      )}
      {value.custom &&
        FIELDS.map(([key, label, min, max]) => (
          <Field key={key} label={label}>
            <input
              type="number"
              className="w-28"
              min={min}
              max={max}
              value={value.custom?.[key]}
              onChange={(e) =>
                value.custom && onChange({ ...value, custom: { ...value.custom, [key]: Number(e.target.value) } })
              }
            />
          </Field>
        ))}
    </div>
  );
}

const IMPACT: Record<string, Tone> = { critical: "danger", serious: "danger", moderate: "warning" };
function resultOf({ mode, score: value }: AuditSummary["audits"][number]): readonly [Tone, string] {
  if (mode === "notApplicable") return ["muted", "Not used"];
  if (mode === "error") return ["danger", "Error"];
  if (mode === "informative" || value === null) return ["network", "Info"];
  const points = Math.round(value * 100);
  return [scoreTone(points), points >= 90 ? "Passed" : `${points} of 100`];
}

function Report({ audit, sessionId }: { audit: AuditSummary; sessionId: string }) {
  const { report } = useStore();
  const [category, setCategory] = useState(audit.categories[0]?.id ?? "");
  const [passed, setPassed] = useState(false);
  const audits = audit.audits.filter(
    (a) =>
      a.category === category &&
      a.mode !== "manual" &&
      (passed || a.score === null ? passed || a.mode === "error" : a.score < 0.9),
  );
  const savings = [...new Map(audit.audits.map((a) => [a.id, a])).values()]
    .filter((a) => a.category === category)
    .map((a) => ({ audit: a, text: savingsText(a.opportunity), weight: weightOf(a.opportunity) }))
    .filter((s) => s.text)
    .sort((a, b) => b.weight - a.weight);
  const manual = audit.audits.filter((a) => a.category === category && a.mode === "manual");
  const heaviest = Math.max(0, ...savings.map((s) => s.weight));
  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-3 p-4">
      {audit.runtimeError && <ErrorText>Lighthouse runtime error: {audit.runtimeError}</ErrorText>}
      {audit.warnings.map((w) => (
        <p key={w} className="m-0 flex items-start gap-2 text-(--warning)">
          <Icon name="warning" />
          {w}
        </p>
      ))}
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields */}
      <div role="group" aria-label="Category" className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5">
        {audit.categories.map((c) => {
          const points = c.score === null ? null : Math.round(c.score * 100);
          return (
            <button
              key={c.id}
              type="button"
              className="card justify-start! gap-3.5! p-3.5! text-left"
              aria-label={`${c.title}: ${score(c.score)}`}
              aria-pressed={c.id === category}
              onClick={() => setCategory(c.id)}
            >
              <span className="text-(--text)">
                <Ring share={(points ?? 0) / 100} tone={scoreTone(points)} size={62}>
                  {score(c.score)}
                </Ring>
              </span>
              <span className="font-semibold">{c.title}</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-(--muted)">
          Lighthouse {audit.lighthouseVersion}, {audit.formFactor}, {audit.throttlingMethod} throttling
          {audit.throttlingValues ? `, ${audit.throttlingValues}` : ""} (scores and timings are{" "}
          {METHODS[audit.throttlingMethod as Method]?.note ?? "as Lighthouse reports them"}).{" "}
          <span className="mono break-all">{audit.url}</span>
        </p>
        <button
          type="button"
          onClick={() => call("audits.raw", { sessionId }).then((f) => saveText(f.fileName, f.json), report)}
        >
          Export raw report (unredacted)
        </button>
      </div>
      {savings.length > 0 && (
        <Card title="Where the most can be saved (estimates by Lighthouse)" hint="Largest first">
          <DataTable
            label="Opportunities"
            heads={["Improvement", "Estimated savings", "Affected"]}
            rows={savings.map(({ audit: a, text, weight }) => ({
              key: a.id,
              cells: [
                a.title,
                // Only time is drawn: bytes have another scale.
                weight < 1 ? (
                  text
                ) : (
                  <Bar key="s" value={weight} max={heaviest} token="good" className="w-24">
                    {text}
                  </Bar>
                ),
                `${a.opportunity?.items.length ?? 0} listed`,
              ],
            }))}
          />
        </Card>
      )}
      <Card
        title="Audits"
        hint={passed ? "All checks of this category" : "Only what did not pass"}
        actions={
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={passed} onChange={(e) => setPassed(e.target.checked)} /> Show all audits
          </label>
        }
      >
        {audits.length === 0 && <p className="m-0 text-(--muted)">Everything that can be checked here passed.</p>}
        <ul className="m-0 list-none divide-y divide-(--line) p-0">
          {audits.map((a) => {
            const [tone, result] = resultOf(a);
            return (
              <li key={a.id} className="flex items-start gap-3 py-2">
                <span className="w-[104px] shrink-0">
                  <Badge tone={tone}>{result}</Badge>
                </span>
                <details className="min-w-0 flex-1">
                  <summary>{a.title}</summary>
                  <p className="max-w-[85ch] text-(--muted)">{a.description}</p>
                  {a.opportunity && a.opportunity.items.length > 0 && (
                    <DataTable
                      label={`Affected by ${a.title}`}
                      heads={["Resource or element", "Time", "Size"]}
                      rows={keyed(a.opportunity.items, (item) => item.what).map(({ key, item }) => ({
                        key,
                        cells: [
                          <span key="w" className="mono break-all">
                            {item.what}
                          </span>,
                          item.wastedMs === null ? "" : ms(item.wastedMs),
                          item.wastedBytes === null ? "" : bytes(Math.round(item.wastedBytes)),
                        ],
                      }))}
                    />
                  )}
                </details>
                <span className="max-w-[260px] text-right text-(--muted)">{a.displayValue}</span>
                {isFailedAudit(a) && <FixWithAi view="audit" ruleId={`lighthouse-${a.id}`} title={a.title} compact />}
              </li>
            );
          })}
        </ul>
        {manual.length > 0 && (
          <details className="mt-3">
            <summary>Manual checks ({manual.length})</summary>
            <ul>
              {manual.map((a) => (
                <li key={a.id}>{a.title}</li>
              ))}
            </ul>
          </details>
        )}
      </Card>
      <Card
        title="Accessibility (axe-core)"
        hint={
          audit.axe
            ? `${audit.axe.violations.length} violated rule(s), ${audit.axe.passes} passed, ${audit.axe.incomplete} need review. axe ${audit.axe.version}, page state after load.`
            : undefined
        }
      >
        {audit.axeError && <ErrorText>axe did not run: {audit.axeError}</ErrorText>}
        <ul className="m-0 list-none divide-y divide-(--line) p-0">
          {audit.axe?.violations.map((v) => (
            <li key={v.id} className="flex items-start gap-3 py-2">
              <span className="w-[104px] shrink-0">
                <Badge tone={IMPACT[v.impact] ?? "network"}>{v.impact}</Badge>
              </span>
              <details className="min-w-0 flex-1">
                <summary>
                  {v.help} ({v.nodes.length} element{v.nodes.length === 1 ? "" : "s"})
                </summary>
                <ul className="mono mt-2 mb-1 flex list-none flex-col gap-1 p-0">
                  {keyed(v.nodes, (n) => n).map(({ key, item }) => (
                    <li key={key} className="break-all">
                      {item}
                    </li>
                  ))}
                </ul>
                <span className="mono break-all text-(--muted)">{v.helpUrl}</span>
              </details>
              <FixWithAi view="audit" ruleId={`axe-${v.id}`} title={v.help} compact />
            </li>
          ))}
        </ul>
      </Card>
      <p className="m-0 text-(--muted)">
        Automated checks cannot establish WCAG conformance or search ranking. Also check keyboard navigation, screen
        reader output and visual context by hand.
      </p>
    </div>
  );
}

export function Audit() {
  const { audit } = useStore();
  const set = (change: Partial<typeof audit>) => useStore.setState({ audit: { ...audit, ...change } });
  return (
    <Panel
      view="audit"
      actions={
        <>
          <FixWithAi view="audit" />
          <span className="text-(--muted)">For the next audit</span>
          <Segmented
            label="Audit form factor"
            value={audit.formFactor}
            options={[
              ["mobile", "Mobile"],
              ["desktop", "Desktop"],
            ]}
            onChange={(formFactor) => set({ formFactor })}
          />
        </>
      }
    >
      <Throttling value={audit.throttling} onChange={(throttling) => set({ throttling })} />
      <SessionData
        empty="Select an audit session, or run an audit. It uses a fresh browser without saved logins."
        action={{ label: "Audit this page", run: () => void runAudit() }}
        load={(sessionId) => call("audits.get", { sessionId })}
      >
        {(result, sessionId) => <Report key={sessionId} audit={result} sessionId={sessionId} />}
      </SessionData>
    </Panel>
  );
}
