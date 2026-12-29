import { type CaptureConfig, DEVICES, NETWORKS, type RunGroup, type Session } from "@lagball/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { Icon } from "../icons.tsx";
import { isActive, useActiveSession, useStore } from "../store.ts";
import { DataTable, ErrorText, Field, Heading, NoProject, Note, Panel, useLoad } from "../ui.tsx";
import { Badge, Bar } from "../viz.tsx";
import { openPanel } from "../workspace.tsx";

/** What the candidate may change. Exactly one of these differs, which the engine checks again. */
const VARIABLES = {
  blockUrls: "Block requests",
  network: "Network",
  cpuSlowdown: "CPU slowdown",
  cache: "Cache",
  device: "Device and viewport",
  serviceWorkers: "Service workers",
} as const;
type Variable = keyof typeof VARIABLES;

function ValueInput({
  variable,
  value,
  onChange,
}: {
  variable: Variable;
  value: string;
  onChange: (v: string) => void;
}) {
  const labels = (table: Record<string, { label: string }>) => Object.entries(table).map(([id, v]) => [id, v.label]);
  const options: Partial<Record<Variable, string[][]>> = {
    network: labels(NETWORKS),
    device: labels(DEVICES),
    cache: [
      ["cold", "Cold"],
      ["warm", "Warm"],
    ],
    serviceWorkers: [
      ["allow", "Allow"],
      ["block", "Block"],
    ],
  };
  const list = options[variable];
  return (
    <Field label={variable === "blockUrls" ? "Candidate: URL pattern to block (* allowed)" : "Candidate value"}>
      {list ? (
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose</option>
          {list.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={variable === "cpuSlowdown" ? "number" : "text"}
          size={40}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

function Groups({ groups, sessions }: { groups: readonly RunGroup[]; sessions: readonly Session[] }) {
  const report = useStore((s) => s.report);
  const show = (group: RunGroup) => {
    const runs = sessions.filter((s) => s.groupId === group.id && s.state !== "cancelled" && !isActive(s));
    const ids = (variant: Session["variant"]) => runs.filter((s) => s.variant === variant).map((s) => s.id);
    useStore.setState(
      group.kind === "experiment"
        ? { baselineIds: ids("baseline"), candidateIds: ids("candidate") }
        : {
            candidateIds: ids(null),
            baselineIds: useStore.getState().baselineIds.filter((id) => !ids(null).includes(id)),
          },
    );
    openPanel("compare");
  };
  return (
    <DataTable
      label="Run groups"
      heads={["Name", "Changed setting", "Runs", "Failed", "Actions"]}
      empty="No repeated runs yet."
      rows={groups.map((g) => {
        const runs = sessions.filter((s) => s.groupId === g.id);
        const running = runs.some(isActive);
        const failed = runs.filter((s) => s.state === "failed").length;
        return {
          key: g.id,
          cells: [
            g.name,
            g.variable ? (VARIABLES[g.variable as Variable] ?? g.variable) : "none, repeated runs",
            <Bar key="runs" value={runs.filter((s) => s.state === "completed").length} max={runs.length} token="good">
              {runs.filter((s) => s.state === "completed").length} completed
            </Bar>,
            failed ? (
              <Badge key="failed" tone="danger">
                {failed}
              </Badge>
            ) : (
              0
            ),
            <span key="actions" className="flex gap-2">
              <button type="button" disabled={running || runs.length === 0} onClick={() => show(g)}>
                {g.kind === "experiment" ? "Compare both sides" : "Use as candidate"}
              </button>
              {running && (
                <button type="button" onClick={() => call("runs.cancel", { id: g.id }).catch(report)}>
                  Cancel
                </button>
              )}
            </span>,
          ],
        };
      })}
    />
  );
}

export function Experiments() {
  const { projectId, environmentId, path, capture, scenarioId, sessions, report } = useStore();
  const active = useActiveSession();
  const [name, setName] = useState("");
  const [count, setCount] = useState(5);
  const [variable, setVariable] = useState<Variable | "">("");
  const [value, setValue] = useState("");
  const groups = useLoad(`runs ${projectId}`, async () => (projectId ? call("runs.list", { projectId }) : []));
  if (!projectId || !environmentId) return <NoProject view="experiments" />;

  const candidate: CaptureConfig | null = !variable
    ? null
    : ({
        ...capture,
        [variable]:
          variable === "blockUrls" ? [...capture.blockUrls, value] : variable === "cpuSlowdown" ? Number(value) : value,
      } as CaptureConfig);
  const start = () =>
    call("runs.start", {
      projectId,
      environmentId,
      path,
      name,
      count,
      config: capture,
      ...(scenarioId ? { scenarioId } : {}),
      ...(candidate ? { candidate } : {}),
    }).then(groups.reload, report);
  const total = count * (candidate ? 2 : 1);
  return (
    <Panel view="experiments">
      <Note>
        Repeats the recording with the current settings ({capture.device}, network {capture.network}, {capture.mode},{" "}
        {scenarioId ? "with the selected journey" : `path ${path}, ${capture.maxDurationSec} s each`}). To test an idea,
        change one setting: baseline and candidate runs then alternate.
      </Note>
      <form
        className="card m-4 grid max-w-[760px] grid-cols-2 gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <Field label="Name of the runs">
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Runs per side (3 or more, better 5)">
          <input type="number" min={1} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} />
        </Field>
        <Field label="Setting to change in the candidate">
          <select
            value={variable}
            onChange={(e) => {
              setVariable(e.target.value as Variable | "");
              setValue("");
            }}
          >
            <option value="">None: only repeat</option>
            {Object.entries(VARIABLES).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {variable && <ValueInput variable={variable} value={value} onChange={setValue} />}
        <button
          type="submit"
          className="primary w-max self-end"
          disabled={!name.trim() || active !== null || (variable !== "" && !value.trim())}
        >
          <Icon name="play" />
          Start {total} recording(s)
        </button>
      </form>
      {variable === "blockUrls" && (
        <Note>
          Blocking a script can break the page or change what it does. Use a journey with checks, so that a broken page
          fails instead of looking fast. Blocked requests count as failed.
        </Note>
      )}
      <Heading>Earlier runs</Heading>
      {groups.error && <ErrorText>{groups.error}</ErrorText>}
      <Groups groups={groups.data ?? []} sessions={sessions} />
    </Panel>
  );
}
