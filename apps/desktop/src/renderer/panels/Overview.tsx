// The first view: how the page is doing in the chosen session, what to fix first, and how to go on.
import type { AuditSummary, Finding, Manifest, NetworkRequest, SessionMetric, Telemetry } from "@lagball/contracts";
import { type FormEvent, useState } from "react";
import { inspectPage, runAudit, startRecording } from "../actions.ts";
import { call } from "../api.ts";
import { useDebug } from "../debug.ts";
import { Icon, type IconName } from "../icons.tsx";
import { conditionKey } from "../sessions.ts";
import { startTour } from "../shell/Tour.tsx";
import { useActiveSession, useCurrentSession, useStore } from "../store.ts";
import { bytes, Field, ms, Panel, SessionData, useLoad } from "../ui.tsx";
import { Badge, Breakdown, BusyStrip, Card, Ring, Spark, scoreTone, TYPE_TOKENS, tokenOf } from "../viz.tsx";
import { openPanel } from "../workspace.tsx";
import { longTasksOf, placesOf, SEVERITY } from "./Findings.tsx";
import { VitalCards } from "./Vitals.tsx";

/** One address is enough to begin. It becomes a project with one environment, which can be changed later. */
function Welcome() {
  const report = useStore((s) => s.report);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  async function begin(event: FormEvent, next: () => Promise<void>) {
    event.preventDefault();
    setBusy(true);
    try {
      // A server on this computer rarely has a certificate.
      const scheme = /^(localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i.test(address) ? "http" : "https";
      const url = new URL(/^https?:\/\//i.test(address) ? address : `${scheme}://${address}`);
      const { loadProjects, selectProject } = useStore.getState();
      const project = await call("projects.create", { name: url.host, description: "" });
      await call("environments.create", { projectId: project.id, name: "site", baseUrl: url.origin });
      useStore.setState({ path: `${url.pathname}${url.search}` });
      await loadProjects();
      await selectProject(project.id);
      await next();
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="mx-auto flex max-w-[620px] flex-col gap-5 px-5 py-16"
      onSubmit={(e) => void begin(e, startRecording)}
    >
      <div>
        <h3 className="title m-0 text-[28px] leading-tight">Which page do you want to look at?</h3>
        <p className="m-0 mt-2 text-[14px] text-(--muted)">
          Enter an address. Lagball opens it in its own Chrome, measures what happens and tells you what to improve.
          Everything stays on this computer.
        </p>
      </div>
      <Field label="Address (only sites you are authorized to test)">
        <input
          required
          className="mono min-h-11! text-[14px]!"
          placeholder="localhost:3000 or https://example.com/page"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap gap-2.5">
        <button type="submit" className="primary min-h-10! px-5!" disabled={busy || !address.trim()}>
          <Icon name="record" />
          Record it
        </button>
        <button
          type="button"
          className="min-h-10!"
          disabled={busy || !address.trim()}
          onClick={(e) => void begin(e, runAudit)}
        >
          <Icon name="audit" />
          Audit it
        </button>
        <button
          type="button"
          className="min-h-10!"
          disabled={busy || !address.trim()}
          onClick={(e) => void begin(e, inspectPage)}
        >
          <Icon name="browser" />
          Open and inspect it
        </button>
      </div>
      <button type="button" className="w-max" onClick={startTour}>
        <Icon name="play" />
        Take the tour
      </button>
      <p className="m-0 text-(--muted)">
        Several sites, or a test and a live version?{" "}
        <button type="button" className="link text-(--accent)!" onClick={() => openPanel("projects")}>
          Set up a project
        </button>
      </p>
    </form>
  );
}

const WAYS: readonly { icon: IconName; title: string; text: string; run: () => Promise<void> }[] = [
  {
    icon: "record",
    title: "Record",
    text: "Use the page while Lagball measures speed, requests and jumps. Finds problems by itself.",
    run: startRecording,
  },
  {
    icon: "audit",
    title: "Audit",
    text: "Lets Lighthouse and axe score speed, accessibility and best practices.",
    run: runAudit,
  },
  {
    icon: "browser",
    title: "Inspect",
    text: "Open the page beside its elements, console, requests, code and storage.",
    run: inspectPage,
  },
];

function Ways() {
  const environmentId = useStore((s) => s.environmentId);
  const busy = useActiveSession() !== null;
  const debugging = useDebug((s) => s.state !== null);
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-2.5">
      {WAYS.map(({ icon, title, text, run }) => (
        <button
          key={title}
          type="button"
          className="card items-start! justify-start! gap-3! p-4! text-left"
          disabled={!environmentId || busy || (debugging && icon !== "browser")}
          onClick={() => void run()}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-(--accent)/14 text-(--accent)">
            <Icon name={icon} />
          </span>
          <span>
            <span className="title block text-[14px]">{title}</span>
            <span className="font-normal text-(--muted)">{text}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

function Problems({ findings }: { findings: readonly Finding[] }) {
  const select = useStore((s) => s.select);
  const serious = findings.filter((f) => f.severity !== "info").length;
  return (
    <Card
      title="Fix first"
      hint={
        findings.length
          ? `${findings.length} found, ${serious} of them serious`
          : "No rule fired. That does not prove the page has no problems."
      }
      actions={
        findings.length > 0 && (
          <button type="button" onClick={() => openPanel("findings")}>
            All findings
            <Icon name="arrow" size={13} />
          </button>
        )
      }
      className="basis-full!"
    >
      <ol className="m-0 flex list-none flex-col gap-1 p-0">
        {findings.slice(0, 4).map((f) => (
          <li key={f.ruleId}>
            <button
              type="button"
              className="quiet w-full justify-start! gap-3! px-2! py-2! text-left"
              onClick={() => {
                const at = f.evidence.find((e) => e.startMs !== null)?.startMs;
                if (at != null) select({ range: [at, at + 50], requestId: null });
                openPanel(placesOf(f)[0] ?? "findings");
              }}
            >
              <span className="w-[128px] shrink-0">
                <Badge tone={SEVERITY[f.severity].tone}>{SEVERITY[f.severity].text}</Badge>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{f.title}</span>
                <span className="line-clamp-1 font-normal text-(--muted)">{f.fix}</span>
              </span>
              <Icon name="arrow" size={14} />
            </button>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** Types without a color of their own are added up. */
function Weight({ requests }: { requests: readonly NetworkRequest[] }) {
  const totals = new Map<string, number>(Object.keys(TYPE_TOKENS).map((type) => [type, 0]));
  for (const r of requests) {
    const type = totals.has(r.type) ? r.type : "Other";
    totals.set(type, (totals.get(type) ?? 0) + (r.encodedBytes ?? 0));
  }
  const parts = [...totals].filter(([, size]) => size > 0);
  const total = parts.reduce((sum, [, size]) => sum + size, 0);
  const failed = requests.filter((r) => r.state === "failed").length;
  return (
    <Card
      title="What was loaded"
      hint={`${bytes(total)} in ${requests.length} requests${failed ? `, ${failed} failed` : ""}`}
      actions={
        <button type="button" onClick={() => openPanel("network")}>
          Requests
        </button>
      }
    >
      <Breakdown
        label="Transferred by type"
        format={bytes}
        parts={parts.map(([label, value]) => ({ label, value, token: tokenOf(label) }))}
      />
    </Card>
  );
}

function Busy({ telemetry, endMs }: { telemetry: Telemetry; endMs: number }) {
  const select = useStore((s) => s.select);
  const tasks = longTasksOf(telemetry);
  const over = tasks.reduce((sum, t) => sum + Math.max(0, t.durationMs - 50), 0);
  return (
    <Card
      title="When it could not respond"
      hint={tasks.length ? `${tasks.length} long tasks, ${ms(over)} beyond 50 ms` : "No task was longer than 50 ms"}
      actions={
        <button type="button" onClick={() => openPanel("timeline")}>
          Timeline
        </button>
      }
    >
      <BusyStrip
        tasks={tasks}
        endMs={endMs}
        onPick={(range) => {
          select({ range, requestId: null });
          openPanel("timeline");
        }}
      />
    </Card>
  );
}

// The formatters are wrapped: the views import each other in a circle, so `ms` does not exist yet when this runs.
const HISTORY = [
  ["LCP", "Main content (LCP)", (v: number) => ms(v)],
  ["transfer-bytes", "Transferred", (v: number) => bytes(Math.round(v))],
  ["long-task-excess", "Long task time beyond 50 ms", (v: number) => ms(v)],
] as const;

/** Earlier sessions with the same settings only, since others cannot be compared. */
function History({ metrics }: { metrics: readonly SessionMetric[] }) {
  const { sessions } = useStore();
  const session = useCurrentSession();
  const key = session && conditionKey(session);
  const same = sessions
    .filter((s) => key && conditionKey(s) === key)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const lines = HISTORY.flatMap(([name, label, format]) => {
    const values = new Map(metrics.filter((m) => m.name === name).map((m) => [m.sessionId, m.value]));
    const points = same.flatMap((s) => values.get(s.id) ?? []);
    return points.length > 1 ? [{ name, label, format, points }] : [];
  });
  if (!lines.length) return null;
  return (
    <Card
      title="Over time"
      hint="Sessions of this project with equal settings"
      className="basis-full!"
      actions={
        <button type="button" onClick={() => openPanel("compare")}>
          Compare sessions
        </button>
      }
    >
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-5">
        {lines.map(({ name, label, format, points }) => (
          <div key={name}>
            <div className="flex justify-between gap-3">
              <span className="text-(--muted)">{label}</span>
              <strong>{format(points.at(-1) ?? 0)}</strong>
            </div>
            <Spark
              points={points}
              label={`${label} in ${points.length} sessions, last ${format(points.at(-1) ?? 0)}`}
            />
          </div>
        ))}
      </div>
    </Card>
  );
}

function Scores({ audit }: { audit: AuditSummary }) {
  return (
    <Card
      title="Scores"
      hint={`Lighthouse ${audit.lighthouseVersion}, ${audit.formFactor}`}
      actions={
        <button type="button" onClick={() => openPanel("audit")}>
          Open the audit
        </button>
      }
    >
      <ul className="m-0 flex list-none flex-wrap gap-x-10 gap-y-4 p-0">
        {audit.categories.map((c) => {
          const score = c.score === null ? null : Math.round(c.score * 100);
          return (
            <li key={c.id} className="flex items-center gap-3">
              <Ring share={(score ?? 0) / 100} tone={scoreTone(score)} size={72}>
                {score ?? "n/a"}
              </Ring>
              <span className="font-semibold">{c.title}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

interface Result {
  readonly manifest: Manifest | null;
  readonly findings: readonly Finding[];
  readonly telemetry: Telemetry | null;
  readonly requests: readonly NetworkRequest[];
  readonly audit: AuditSummary | null;
}
function Session({ result: { manifest, findings, telemetry, requests, audit } }: { result: Result }) {
  const session = useCurrentSession();
  const projectId = useStore((s) => s.projectId);
  const metrics = useLoad(`overview ${projectId} ${session?.updatedAt}`, async () =>
    projectId ? call("metrics.list", { projectId }) : [],
  );
  const url = audit?.url ?? manifest?.url;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h3 className="title m-0 truncate text-[20px]" title={url}>
            {url?.replace(/^https?:\/\//, "").replace(/\/$/, "") ?? session?.label}
          </h3>
          <p className="m-0 text-(--muted)">
            {manifest
              ? `Recorded for ${(manifest.durationMs / 1000).toFixed(0)} s in ${manifest.browser.product} ${manifest.browser.version}, ${manifest.config.device}, network ${manifest.config.network}`
              : audit
                ? `Audited, ${audit.formFactor}`
                : `This ${session?.kind} left no summary`}
          </p>
        </div>
      </div>
      {audit && <Scores audit={audit} />}
      {telemetry && <VitalCards vitals={new Map(telemetry.vitals.map((v) => [v.name, v]))} />}
      <div className="flex flex-wrap gap-2.5 [&>*]:flex-[1_1_330px]">
        <Problems findings={findings} />
        {requests.length > 0 && <Weight requests={requests} />}
        {telemetry && manifest && <Busy telemetry={telemetry} endMs={manifest.durationMs} />}
        <History metrics={metrics.data ?? []} />
      </div>
      {telemetry && (
        <p className="m-0 text-(--muted)">
          One lab run on this computer. The limits beside the vitals are meant for the 75th percentile of real visitors.
        </p>
      )}
    </>
  );
}

export function Overview() {
  const { projectId, sessions } = useStore();
  if (!projectId) {
    return (
      <Panel view="overview">
        <Welcome />
      </Panel>
    );
  }
  return (
    <Panel view="overview">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-3 p-4">
        {sessions.length > 0 && (
          <SessionData
            empty=""
            load={async (sessionId): Promise<Result> => {
              const [{ manifest }, findings, telemetry, requests, audit] = await Promise.all([
                call("sessions.get", { id: sessionId }),
                call("findings.list", { sessionId }),
                call("telemetry.get", { sessionId }),
                call("network.list", { sessionId }),
                call("audits.get", { sessionId }),
              ]);
              return { manifest, findings, telemetry, requests, audit };
            }}
          >
            {(result, sessionId) => <Session key={sessionId} result={result} />}
          </SessionData>
        )}
        {/* With results on screen, the top bar is where the next step is taken. */}
        {sessions.length === 0 && (
          <>
            <h3 className="title m-0 mt-2 text-[14px]">Nothing is recorded yet. Choose how to begin</h3>
            <Ways />
          </>
        )}
      </div>
    </Panel>
  );
}
