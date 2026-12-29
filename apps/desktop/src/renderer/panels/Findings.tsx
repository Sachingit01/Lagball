import type { Finding, NetworkRequest, Telemetry } from "@lagball/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { Icon } from "../icons.tsx";
import { FixWithAi } from "../shell/AiFix.tsx";
import { useStore } from "../store.ts";
import { bytes, Empty, keyed, ms, Panel, SessionData } from "../ui.tsx";
import { Badge, Bar, BusyStrip, type Tone } from "../viz.tsx";
import { openPanel, PANELS, type PanelId } from "../workspace.tsx";
import { VitalParts } from "./Vitals.tsx";

export const SEVERITY: Record<Finding["severity"], { tone: Tone; text: string }> = {
  critical: { tone: "danger", text: "Critical" },
  warning: { tone: "warning", text: "Warning" },
  info: { tone: "network", text: "Could be better" },
};
const ORDER = ["critical", "warning", "info"] as const;

/** Where the evidence of a rule can be looked at. */
const PLACES: Record<string, readonly PanelId[]> = {
  "vital-lcp": ["network", "timeline"],
  "vital-inp": ["timeline", "cpu"],
  "vital-cls": ["rendering"],
  "long-tasks": ["timeline", "cpu"],
  "failed-requests": ["network"],
  "large-resources": ["network", "resources"],
  "oversized-images": ["resources"],
  "unexecuted-script": ["coverage"],
  "uncompressed-text": ["network"],
  "no-cache-policy": ["network"],
  "script-errors": ["live"],
  "slow-frames": ["rendering", "timeline"],
  "hot-functions": ["cpu", "timeline"],
  "leak-suspects": ["memory"],
  "detached-nodes": ["memory"],
};
export const placesOf = ({ ruleId }: Pick<Finding, "ruleId">): readonly PanelId[] => PLACES[ruleId] ?? ["audit"];

export interface Observed {
  readonly telemetry: Telemetry | null;
  readonly requests: readonly NetworkRequest[];
}
export const longTasksOf = (telemetry: Telemetry | null) =>
  (telemetry?.marks ?? [])
    .filter((m) => m.kind === "longtask")
    .map((m) => ({ startMs: m.t / 1000, durationMs: m.durationUs / 1000 }));

/** The measured values behind a finding as a picture, when there is more to see than one number. */
function Picture({ finding, telemetry, requests }: { finding: Finding } & Observed) {
  const select = useStore((s) => s.select);
  const vital = telemetry?.vitals.find((v) => `vital-${v.name.toLowerCase()}` === finding.ruleId);
  if (vital) return <VitalParts vital={vital} />;
  if (finding.ruleId === "long-tasks") {
    const tasks = longTasksOf(telemetry);
    const end = Math.max(
      ...tasks.map((t) => t.startMs + t.durationMs),
      ...(telemetry?.samples ?? []).map((s) => s.t / 1000),
    );
    return (
      <BusyStrip
        tasks={tasks}
        endMs={end}
        onPick={(range) => {
          select({ range, requestId: null });
          openPanel("timeline");
        }}
      />
    );
  }
  const ids = new Set(finding.evidence.filter((e) => e.source === "network").map((e) => e.ref));
  const named = requests
    .filter((r) => ids.has(r.id))
    .sort((a, b) => (b.decodedBytes ?? 0) - (a.decodedBytes ?? 0))
    .slice(0, 5);
  if (!named.length) return null;
  const max = Math.max(...named.map((r) => r.decodedBytes ?? 0));
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {named.map((r) => (
        <li key={r.id} className="flex items-center gap-3">
          <Bar value={r.decodedBytes ?? 0} max={max} className="w-28">
            <span className="inline-block w-16">{r.state === "failed" ? "failed" : bytes(r.decodedBytes)}</span>
          </Bar>
          <button
            type="button"
            className="link mono min-w-0 truncate"
            title={r.url}
            onClick={() => {
              select({ requestId: r.id, range: [r.startMs, r.endMs ?? r.startMs + 50] });
              openPanel("network");
            }}
          >
            {r.url}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Card({ finding: f, ...observed }: { finding: Finding } & Observed) {
  const select = useStore((s) => s.select);
  const { tone, text } = SEVERITY[f.severity];
  const vital = f.ruleId.startsWith("vital-") && observed.telemetry !== null;
  return (
    <li className="card overflow-hidden">
      <div className="flex gap-3 p-4">
        <span
          className="grid size-8 shrink-0 place-items-center rounded-lg"
          style={{ color: `var(--${tone})`, background: `color-mix(in oklab, var(--${tone}) 14%, transparent)` }}
        >
          <Icon name={tone === "danger" ? "critical" : tone === "warning" ? "warning" : "info"} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 className="title m-0 text-[14.5px]">
              <span className="sr-only">{text}: </span>
              {f.title}
            </h3>
            <span className="text-[12px] text-(--muted)">
              {f.basis === "measured" ? "Measured in this session" : "Audit model estimate"}, confidence {f.confidence}
            </span>
          </div>
          {!vital && <p className="m-0 max-w-[90ch] break-words whitespace-pre-wrap text-(--muted)">{f.detail}</p>}
          <Picture finding={f} {...observed} />
          <div className="rounded-lg bg-(--base) px-3.5 py-2.5">
            <p className="m-0">
              <strong>What to do:</strong> {f.fix}
            </p>
            <p className="m-0 mt-1 text-(--muted)">
              <strong>Then check:</strong> {f.verify}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FixWithAi view="findings" ruleId={f.ruleId} title={f.title} />
            {placesOf(f).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  const at = f.evidence.find((e) => e.startMs !== null);
                  if (at?.startMs != null) {
                    select({
                      range: [at.startMs, at.startMs + 50],
                      requestId: at.source === "network" ? at.ref : null,
                    });
                  }
                  openPanel(id);
                }}
              >
                <Icon name={id} size={14} />
                Look at it in {PANELS[id].title}
              </button>
            ))}
          </div>
          <details>
            <summary>Evidence ({f.evidence.length})</summary>
            {vital && <p className="mb-0 break-all text-(--muted)">{f.detail}</p>}
            <ul className="mt-2 mb-0 flex list-none flex-col gap-1 p-0">
              {keyed(f.evidence, (e) => `${e.source}:${e.ref}`).map(({ key, item: e }) => (
                <li key={key} className="mono flex flex-wrap items-center gap-2 break-all">
                  {e.source}: {e.ref}
                  {e.startMs !== null && (
                    <button
                      type="button"
                      className="min-h-6!"
                      onClick={() =>
                        select({
                          range: [e.startMs as number, (e.startMs as number) + 50],
                          requestId: e.source === "network" ? e.ref : null,
                        })
                      }
                    >
                      Select {ms(e.startMs)}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <p className="mono mb-0 text-(--muted)">
              Rule {f.ruleId}, version {f.ruleVersion}
            </p>
          </details>
        </div>
      </div>
    </li>
  );
}

function List({ findings, ...observed }: { findings: readonly Finding[] } & Observed) {
  const [severity, setSeverity] = useState<Finding["severity"] | null>(null);
  const shown = findings.filter((f) => !severity || f.severity === severity);
  return (
    <div className="mx-auto flex max-w-[1080px] flex-col gap-3 p-4">
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields */}
      <div role="group" aria-label="Filter by severity" className="flex flex-wrap gap-2.5">
        {ORDER.map((id) => {
          const count = findings.filter((f) => f.severity === id).length;
          return (
            <button
              key={id}
              type="button"
              className="card flex-1 justify-start! gap-3! px-4! py-2.5!"
              aria-pressed={severity === id}
              disabled={count === 0}
              onClick={() => setSeverity(severity === id ? null : id)}
            >
              <span className="figure text-[22px]">{count}</span>
              <Badge tone={SEVERITY[id].tone}>{SEVERITY[id].text}</Badge>
            </button>
          );
        })}
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {shown.map((f) => (
          <Card key={f.ruleId} finding={f} {...observed} />
        ))}
      </ul>
    </div>
  );
}

export function Findings() {
  return (
    <Panel view="findings" actions={<FixWithAi view="findings" />}>
      <SessionData
        empty=""
        load={async (sessionId) => {
          const [findings, telemetry, requests] = await Promise.all([
            call("findings.list", { sessionId }),
            call("telemetry.get", { sessionId }),
            call("network.list", { sessionId }),
          ]);
          return { findings, telemetry, requests };
        }}
      >
        {({ findings, ...observed }, sessionId) =>
          findings.length ? (
            <List key={sessionId} findings={findings} {...observed} />
          ) : (
            <Empty icon="good" title="No problem found">
              No rule fired for this session. That does not prove the page has no problems.
            </Empty>
          )
        }
      </SessionData>
    </Panel>
  );
}
