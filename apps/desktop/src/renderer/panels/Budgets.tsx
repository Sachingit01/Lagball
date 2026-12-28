import { BUDGET_PRESETS, type Budget, BudgetFields, METRICS, metricDefinition } from "@pulse/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { useStore } from "../store.ts";
import { DataTable, Empty, ErrorText, Field, Heading, Note, Panel, useLoad } from "../ui.tsx";
import { formatUnit } from "./Compare.tsx";
import { SessionPicker } from "./SessionPicker.tsx";

const BLANK: BudgetFields = {
  name: "",
  metric: "LCP",
  resourceType: null,
  urlContains: null,
  kind: "absolute",
  warn: 2500,
  fail: 4000,
  missing: "incomplete",
};
const RESOURCE = ["resource-bytes", "resource-count"];
const TONE = {
  pass: "text-(--good)",
  warn: "text-(--warning)",
  fail: "text-(--danger)",
  incomplete: "text-(--warning)",
};
const unitHint = (b: BudgetFields) =>
  b.kind === "relative"
    ? "share, 0.1 is 10% worse"
    : b.metric === "resource-bytes"
      ? "bytes"
      : b.metric === "resource-count"
        ? "count"
        : metricDefinition(b.metric).unit;

function Editor({
  draft,
  onChange,
  onSave,
  onCancel,
}: {
  draft: BudgetFields;
  onChange: (next: BudgetFields) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const set = (change: Partial<BudgetFields>) => onChange({ ...draft, ...change });
  const problem = BudgetFields.safeParse(draft).error?.issues[0];
  const scoped = RESOURCE.includes(draft.metric);
  return (
    <form
      className="grid max-w-[720px] grid-cols-2 gap-3 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <Field label="Budget name">
        <input value={draft.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="Budget metric">
        <select value={draft.metric} onChange={(e) => set({ metric: e.target.value })}>
          {Object.entries(METRICS).map(([id, m]) => (
            <option key={id} value={id}>
              {m.label}
            </option>
          ))}
          <option value="resource-bytes">Decoded bytes of selected resources</option>
          <option value="resource-count">Number of selected resources</option>
        </select>
      </Field>
      <Field label="Limit type">
        <select value={draft.kind} onChange={(e) => set({ kind: e.target.value as BudgetFields["kind"] })}>
          <option value="absolute">Absolute value</option>
          <option value="relative">Change against the baseline</option>
        </select>
      </Field>
      <Field label="When the value is missing">
        <select value={draft.missing} onChange={(e) => set({ missing: e.target.value as BudgetFields["missing"] })}>
          <option value="incomplete">Report as incomplete</option>
          <option value="fail">Fail</option>
        </select>
      </Field>
      <Field label={`Warning beyond (${unitHint(draft)})`}>
        <input type="number" step="any" value={draft.warn} onChange={(e) => set({ warn: e.target.valueAsNumber })} />
      </Field>
      <Field label={`Failure beyond (${unitHint(draft)})`}>
        <input type="number" step="any" value={draft.fail} onChange={(e) => set({ fail: e.target.valueAsNumber })} />
      </Field>
      {scoped && (
        <>
          <Field label="Resource type (such as Script; empty for all)">
            <input value={draft.resourceType ?? ""} onChange={(e) => set({ resourceType: e.target.value || null })} />
          </Field>
          <Field label="URL contains (empty for all)">
            <input value={draft.urlContains ?? ""} onChange={(e) => set({ urlContains: e.target.value || null })} />
          </Field>
        </>
      )}
      <div className="col-span-2 flex items-center gap-3">
        <button type="submit" className="primary" disabled={problem !== undefined}>
          Save budget
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        {problem && draft.name !== "" && <span className="text-(--danger)">{problem.message}</span>}
      </div>
    </form>
  );
}

export function Budgets() {
  const { projectId, baselineIds, candidateIds, report } = useStore();
  const [editing, setEditing] = useState<{ id: string | null; draft: BudgetFields } | null>(null);
  const budgets = useLoad(`budgets ${projectId}`, async () => (projectId ? call("budgets.list", { projectId }) : []));
  const results = useLoad(`${JSON.stringify(budgets.data)}|${baselineIds}|${candidateIds}`, async () =>
    candidateIds.length
      ? call("budgets.evaluate", { sessionIds: [...candidateIds], baselineIds: [...baselineIds] })
      : null,
  );
  if (!projectId) return <Empty>Create a project first.</Empty>;

  const change = (work: Promise<unknown>) => work.then(budgets.reload, report);
  const save = () => {
    if (!editing) return;
    const { id, draft } = editing;
    change(id ? call("budgets.update", { id, budget: draft }) : call("budgets.create", { projectId, budget: draft }));
    setEditing(null);
  };
  const edit = ({ id, projectId: _, ...draft }: Budget) => setEditing({ id, draft });
  const have = new Set(budgets.data?.map((b) => b.name));
  return (
    <Panel
      title="Budgets"
      actions={
        <button type="button" onClick={() => setEditing({ id: null, draft: BLANK })}>
          Add budget
        </button>
      }
    >
      {editing && (
        <Editor
          draft={editing.draft}
          onChange={(draft) => setEditing({ ...editing, draft })}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      )}
      {budgets.error && <ErrorText>{budgets.error}</ErrorText>}
      <DataTable
        label="Budgets"
        heads={["Name", "Metric", "Warning", "Failure", "Actions"]}
        empty="No budgets yet."
        rows={(budgets.data ?? []).map((b) => ({
          key: b.id,
          cells: [
            b.name,
            `${RESOURCE.includes(b.metric) ? `${b.metric} ${b.resourceType ?? "all types"} ${b.urlContains ?? ""}` : metricDefinition(b.metric).label}${b.kind === "relative" ? ", against baseline" : ""}`,
            `${b.warn} ${unitHint(b)}`,
            `${b.fail} ${unitHint(b)}`,
            <span key="actions" className="flex gap-2">
              <button type="button" onClick={() => edit(b)}>
                Edit
              </button>
              <button
                type="button"
                className="danger"
                onClick={() =>
                  window.confirm(`Delete the budget "${b.name}"?`) && change(call("budgets.delete", { id: b.id }))
                }
              >
                Delete
              </button>
            </span>,
          ],
        }))}
      />
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <span className="text-(--muted)">Example budgets, a starting point and not a standard:</span>
        {BUDGET_PRESETS.filter((p) => !have.has(p.name)).map((p) => (
          <button key={p.name} type="button" onClick={() => change(call("budgets.create", { projectId, budget: p }))}>
            {p.name}
          </button>
        ))}
      </div>
      <Heading>Outcome for the candidate sessions</Heading>
      <SessionPicker />
      {results.error && <ErrorText>{results.error}</ErrorText>}
      {results.data ? (
        <DataTable
          label="Budget outcomes"
          heads={["Budget", "Outcome", "Median", "Runs", "Detail"]}
          empty="No budgets to evaluate."
          rows={results.data.map((r) => ({
            key: r.budget.name,
            cells: [
              r.budget.name,
              <strong key="outcome" className={TONE[r.outcome]}>
                {r.outcome}
              </strong>,
              formatUnit(r.actual, r.unit),
              r.runs,
              r.detail,
            ],
          }))}
        />
      ) : (
        <Note>Tick the sessions to check as candidates.</Note>
      )}
    </Panel>
  );
}
