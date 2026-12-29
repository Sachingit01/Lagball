import { type JourneyResult, type Scenario, ScenarioFields, type Step, Step as StepSchema } from "@lagball/contracts";
import { useState } from "react";
import { create } from "zustand";
import { call } from "../api.ts";
import { Icon } from "../icons.tsx";
import { formatLocators, parseLocators } from "../locator-text.ts";
import { useStore } from "../store.ts";
import {
  DataTable,
  ErrorText,
  Field,
  Heading,
  keyed,
  ms,
  NoProject,
  Note,
  Panel,
  SessionData,
  useLoad,
} from "../ui.tsx";
import { Badge, Bar } from "../viz.tsx";

type Action = Step["action"];
const ACTIONS: Record<Action, string> = {
  navigate: "Go to a path",
  click: "Click",
  fill: "Fill a field",
  press: "Press a key",
  scroll: "Scroll by pixels",
  "wait-visible": "Wait until visible",
  "wait-response": "Wait for a response",
  "assert-visible": "Check: visible",
  "assert-text": "Check: contains text",
  "assert-url": "Check: URL contains",
  "switch-page": "Switch page",
  screenshot: "Screenshot",
  "start-measure": "Start a named measure",
  "stop-measure": "Stop a named measure",
  "heap-snapshot": "Heap snapshot (Memory mode)",
};
const ON_ELEMENT: readonly Action[] = ["click", "fill", "wait-visible", "assert-visible", "assert-text"];
/** The one text argument of the simple actions. */
const TEXT_FIELD: Partial<Record<Action, readonly [string, string]>> = {
  navigate: ["path", "Path"],
  press: ["key", "Key, such as Enter or Tab"],
  "wait-response": ["urlContains", "URL contains"],
  "assert-text": ["text", "Expected text"],
  "assert-url": ["contains", "URL contains"],
  screenshot: ["name", "Name"],
  "start-measure": ["name", "Measure name"],
  "stop-measure": ["name", "Measure name"],
  "heap-snapshot": ["name", "Name"],
};

/** A step while it is edited: fields may still be empty or invalid. */
interface Draft {
  readonly id: string;
  readonly action: Action;
  readonly timeoutMs: number;
  readonly locatorText: string;
  readonly fields: Readonly<Record<string, unknown>>;
}
const toDraft = ({ id, action, timeoutMs, ...rest }: Step): Draft => {
  const { locators, ...fields } = rest as Record<string, unknown> & { locators?: Parameters<typeof formatLocators>[0] };
  return { id, action, timeoutMs, locatorText: locators ? formatLocators(locators) : "", fields };
};
const newStep = (action: Action): Draft => ({
  id: crypto.randomUUID(),
  action,
  timeoutMs: 10_000,
  locatorText: "",
  fields:
    action === "switch-page"
      ? { to: "latest" }
      : action === "scroll"
        ? { y: 600 }
        : action === "heap-snapshot"
          ? { name: "", forceGc: true }
          : action === "fill"
            ? { value: "" }
            : action === "navigate"
              ? { path: "/" }
              : {},
});
function toStep({ id, action, timeoutMs, locatorText, fields }: Draft): { step: unknown; error: string | null } {
  const { locators, error } = ON_ELEMENT.includes(action)
    ? parseLocators(locatorText)
    : { locators: null, error: null };
  const step = { id, action, timeoutMs, ...fields, ...(locators ? { locators } : {}) };
  const problem = StepSchema.safeParse(step).error?.issues[0];
  return { step, error: error ?? (problem ? `${problem.path.join(".")}: ${problem.message}` : null) };
}

function StepEditor({
  draft,
  index,
  onChange,
  onMove,
  onRemove,
}: {
  draft: Draft;
  index: number;
  onChange: (next: Draft) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { action, fields } = draft;
  const set = (change: Record<string, unknown>) => onChange({ ...draft, fields: { ...fields, ...change } });
  const without = (name: string) => Object.fromEntries(Object.entries(fields).filter(([k]) => k !== name));
  const text = TEXT_FIELD[action];
  const { error } = toStep(draft);
  return (
    <li className="border-b border-(--line) py-3" aria-label={`Step ${index + 1}`}>
      <div className="flex flex-wrap items-end gap-3">
        <strong className="mb-1 grid size-6 place-items-center rounded-full bg-(--accent)/14 text-(--accent)">
          {index + 1}
        </strong>
        <Field label="Action">
          <select value={action} onChange={(e) => onChange({ ...newStep(e.target.value as Action), id: draft.id })}>
            {Object.entries(ACTIONS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {ON_ELEMENT.includes(action) && (
          <>
            <Field label="Locators, best first, one per line">
              <textarea
                className="mono"
                rows={2}
                cols={44}
                placeholder="role=button :: Save"
                value={draft.locatorText}
                onChange={(e) => onChange({ ...draft, locatorText: e.target.value })}
              />
            </Field>
            <Field label="Frame (CSS selector, optional)">
              <input
                value={String(fields.frame ?? "")}
                onChange={(e) =>
                  e.target.value ? set({ frame: e.target.value }) : onChange({ ...draft, fields: without("frame") })
                }
              />
            </Field>
          </>
        )}
        {text && (
          <Field label={text[1]}>
            <input value={String(fields[text[0]] ?? "")} onChange={(e) => set({ [text[0]]: e.target.value })} />
          </Field>
        )}
        {action === "fill" && (
          <>
            <Field label="Value comes from">
              <select
                value={"secret" in fields ? "secret" : "value"}
                onChange={(e) =>
                  onChange({
                    ...draft,
                    fields: { ...without("secret"), value: undefined, [e.target.value]: "" },
                  })
                }
              >
                <option value="value">Text saved in the journey</option>
                <option value="secret">A secret, by name</option>
              </select>
            </Field>
            {"secret" in fields ? (
              <Field label="Secret name">
                <input value={String(fields.secret)} onChange={(e) => set({ secret: e.target.value.toUpperCase() })} />
              </Field>
            ) : (
              <Field label="Text (never put a password here)">
                <input value={String(fields.value ?? "")} onChange={(e) => set({ value: e.target.value })} />
              </Field>
            )}
          </>
        )}
        {action === "scroll" && (
          <Field label="Pixels down">
            <input type="number" value={Number(fields.y)} onChange={(e) => set({ y: Number(e.target.value) })} />
          </Field>
        )}
        {action === "switch-page" && (
          <Field label="To">
            <select value={String(fields.to)} onChange={(e) => set({ to: e.target.value })}>
              <option value="latest">Newest page or popup</option>
              <option value="first">First page</option>
            </select>
          </Field>
        )}
        {action === "heap-snapshot" && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={fields.forceGc === true}
              onChange={(e) => set({ forceGc: e.target.checked })}
            />
            Force garbage collection
          </label>
        )}
        <Field label="Timeout (ms)">
          <input
            type="number"
            min={100}
            max={120_000}
            className="w-24"
            value={draft.timeoutMs}
            onChange={(e) => onChange({ ...draft, timeoutMs: Number(e.target.value) })}
          />
        </Field>
        <span className="ml-auto flex gap-1">
          <button type="button" aria-label={`Move step ${index + 1} up`} onClick={() => onMove(-1)}>
            ↑
          </button>
          <button type="button" aria-label={`Move step ${index + 1} down`} onClick={() => onMove(1)}>
            ↓
          </button>
          <button type="button" className="danger" aria-label={`Remove step ${index + 1}`} onClick={onRemove}>
            Remove
          </button>
        </span>
      </div>
      {error && <p className="m-0 pt-1 pl-9 text-(--warning)">{error}</p>}
    </li>
  );
}

interface Editing {
  readonly id: string | null;
  readonly name: string;
  readonly iterations: number;
  readonly steps: readonly Draft[];
  readonly notes: readonly string[];
}

/** Outlives the panel, which is removed from the page while another tab is in front. */
const useDraft = create<{ editing: Editing | null; capturing: boolean }>(() => ({ editing: null, capturing: false }));
const setEditing = (editing: Editing | null) => useDraft.setState({ editing });
const setCapturing = (capturing: boolean) => useDraft.setState({ capturing });

function Editor({
  editing,
  onChange,
  onSaved,
}: {
  editing: Editing;
  onChange: (next: Editing | null) => void;
  onSaved: () => void;
}) {
  const { projectId, report } = useStore();
  const [action, setAction] = useState<Action>("click");
  const { steps } = editing;
  const setSteps = (next: readonly Draft[]) => onChange({ ...editing, steps: next });
  const built = steps.map(toStep);
  const definition = ScenarioFields.safeParse({
    formatVersion: 1,
    name: editing.name,
    iterations: editing.iterations,
    steps: built.map((b) => b.step),
  });
  const problem = !editing.name.trim()
    ? "Give the journey a name"
    : built.some((b) => b.error)
      ? "Some steps are not complete"
      : definition.error?.issues.map((i) => i.message)[0];
  async function save() {
    if (!projectId || !definition.success) return;
    const { data } = definition;
    try {
      if (editing.id) await call("scenarios.update", { id: editing.id, definition: data });
      else await call("scenarios.create", { projectId, definition: data });
      onChange(null);
      onSaved();
    } catch (error) {
      report(error);
    }
  }
  const move = (index: number, by: -1 | 1) => {
    const next = [...steps];
    const [step] = next.splice(index, 1);
    if (step) next.splice(Math.max(0, index + by), 0, step);
    setSteps(next);
  };
  return (
    <section aria-label="Journey editor" className="card m-4 p-4">
      <div className="flex gap-3">
        <Field label="Journey name">
          <input value={editing.name} onChange={(e) => onChange({ ...editing, name: e.target.value })} />
        </Field>
        <Field label="Repeat all steps (times)">
          <input
            type="number"
            min={1}
            max={50}
            value={editing.iterations}
            onChange={(e) => onChange({ ...editing, iterations: Number(e.target.value) })}
          />
        </Field>
      </div>
      {editing.notes.map((note) => (
        <p key={note} className="m-0 pt-2 text-(--warning)">
          {note}
        </p>
      ))}
      <ol className="m-0 list-none p-0">
        {steps.map((draft, index) => (
          <StepEditor
            key={draft.id}
            draft={draft}
            index={index}
            onChange={(next) => setSteps(steps.map((s) => (s.id === draft.id ? next : s)))}
            onMove={(by) => move(index, by)}
            onRemove={() => setSteps(steps.filter((s) => s.id !== draft.id))}
          />
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2 pt-3">
        <select aria-label="Action to add" value={action} onChange={(e) => setAction(e.target.value as Action)}>
          {Object.entries(ACTIONS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setSteps([...steps, newStep(action)])}>
          Add step
        </button>
        <button type="button" className="primary ml-4" disabled={problem !== undefined} onClick={() => void save()}>
          Save journey
        </button>
        <button type="button" onClick={() => onChange(null)}>
          Discard changes
        </button>
        {problem && <span className="text-(--warning)">{problem}</span>}
      </div>
    </section>
  );
}

function Secrets() {
  const { report } = useStore();
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const names = useLoad("secrets", () => call("secrets.names", {}));
  return (
    <>
      <Heading>Secrets</Heading>
      <Note>
        Kept in memory until Lagball closes, never saved or shown again, and masked in recorded data.{" "}
        {names.data?.length ? `Set now: ${names.data.join(", ")}.` : "None are set."}
      </Note>
      <form
        className="flex flex-wrap items-end gap-3 px-4"
        onSubmit={(e) => {
          e.preventDefault();
          call("secrets.set", { name, value }).then(() => {
            setName("");
            setValue("");
            names.reload();
          }, report);
        }}
      >
        <Field label="New secret name (capitals, digits, _)">
          <input value={name} onChange={(e) => setName(e.target.value.toUpperCase())} />
        </Field>
        <Field label="Secret value">
          <input type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <button type="submit" disabled={!name || !value}>
          Set secret
        </button>
      </form>
    </>
  );
}

function Result({ result }: { result: JourneyResult }) {
  const select = useStore((s) => s.select);
  const longest = Math.max(0, ...result.steps.map((s) => s.endMs - s.startMs));
  const range = (item: { startMs: number; endMs: number }) => (
    <button key="range" type="button" onClick={() => select({ range: [item.startMs, item.endMs] })}>
      {ms(item.startMs)}
    </button>
  );
  return (
    <>
      <Note>
        {result.scenario}, revision {result.revision}. Click a start time to select that range in Timeline and
        Inspector.
      </Note>
      <DataTable
        label="Journey steps"
        heads={["Round", "Action", "Target", "Start", "Duration", "Result"]}
        rows={keyed(result.steps, (s) => `${s.id}${s.iteration}`).map(({ key, item: s }) => ({
          key,
          cells: [
            s.iteration + 1,
            ACTIONS[s.action as Action] ?? s.action,
            <span key="target" className="mono break-all">
              {s.target}
            </span>,
            range(s),
            <Bar key="time" value={s.endMs - s.startMs} max={longest}>
              {ms(s.endMs - s.startMs)}
            </Bar>,
            <span key="status" className="flex flex-wrap items-center gap-2">
              <Badge tone={s.status === "failed" ? "danger" : s.warning ? "warning" : "good"}>{s.status}</Badge>
              {[s.error, s.warning].filter(Boolean).join(". ")}
            </span>,
          ],
        }))}
      />
      <Heading>Named measures</Heading>
      <DataTable
        label="Named measures"
        heads={["Name", "Round", "Start", "Duration", "Long tasks inside", "Time beyond 50 ms"]}
        empty="This journey has no named measure."
        rows={keyed(result.measures, (m) => `${m.name}${m.iteration}`).map(({ key, item: m }) => ({
          key,
          cells: [m.name, m.iteration + 1, range(m), ms(m.endMs - m.startMs), m.longTasks, ms(m.longTaskExcessMs)],
        }))}
      />
      <Note>
        A measure includes the time Lagball needs to find elements and act. It is a repeatable lab value, not what a
        person would experience.
      </Note>
    </>
  );
}

export function Journeys() {
  const { projectId, environmentId, path, scenarioId, report, note } = useStore();
  const { editing, capturing } = useDraft();
  const list = useLoad(`scenarios ${projectId}`, async () => (projectId ? call("scenarios.list", { projectId }) : []));
  if (!projectId) return <NoProject view="journeys" />;

  const edit = ({ id, definition }: Scenario) =>
    setEditing({
      id,
      name: definition.name,
      iterations: definition.iterations,
      steps: definition.steps.map(toDraft),
      notes: [],
    });
  async function toggleCapture() {
    try {
      if (capturing) {
        setCapturing(false);
        const { steps, notes } = await call("scenarios.captureStop", {});
        setEditing({ id: null, name: "", iterations: 1, steps: steps.map(toDraft), notes });
      } else if (projectId && environmentId) {
        await call("scenarios.capture", { projectId, environmentId, path });
        setCapturing(true);
      }
    } catch (error) {
      report(error);
    }
  }
  const remove = (s: Scenario) => {
    if (!window.confirm(`Delete the journey "${s.definition.name}"? Recorded sessions stay.`)) return;
    call("scenarios.delete", { id: s.id }).then(() => {
      if (scenarioId === s.id) useStore.setState({ scenarioId: null });
      list.reload();
    }, report);
  };
  return (
    <Panel
      view="journeys"
      actions={
        <>
          <button
            type="button"
            className={capturing ? "primary" : ""}
            disabled={!capturing && (editing !== null || !environmentId)}
            onClick={() => void toggleCapture()}
          >
            <Icon name={capturing ? "stop" : "record"} />
            {capturing ? "Finish recording actions" : "Record my actions"}
          </button>
          <button
            type="button"
            disabled={capturing || editing !== null}
            onClick={() => setEditing({ id: null, name: "", iterations: 1, steps: [newStep("navigate")], notes: [] })}
          >
            <Icon name="plus" />
            New journey
          </button>
        </>
      }
    >
      {capturing && (
        <p role="status" className="m-0 px-4 pt-4 text-(--warning)">
          A browser window is open. Click and type in it, then finish here. Sensitive-looking values are not recorded.
        </p>
      )}
      {editing && <Editor editing={editing} onChange={setEditing} onSaved={list.reload} />}
      {list.error && <ErrorText>{list.error}</ErrorText>}
      <DataTable
        label="Journeys"
        heads={["Name", "Revision", "Steps", "Rounds", "Actions"]}
        empty="No journeys yet. Record your actions or build one step by step."
        rows={(list.data ?? []).map((s) => ({
          key: s.id,
          selected: s.id === scenarioId,
          cells: [
            s.definition.name,
            s.revision,
            s.definition.steps.length,
            s.definition.iterations,
            <span key="actions" className="flex gap-2">
              <button
                type="button"
                aria-pressed={s.id === scenarioId}
                onClick={() => {
                  const next = scenarioId === s.id ? null : s.id;
                  useStore.setState({ scenarioId: next });
                  note(next ? `Record now runs "${s.definition.name}"` : "Record is manual again");
                }}
              >
                Use for recording
              </button>
              <button type="button" onClick={() => edit(s)}>
                Edit
              </button>
              <button type="button" className="danger" onClick={() => remove(s)}>
                Delete
              </button>
            </span>,
          ],
        }))}
      />
      <Secrets />
      <Heading>Result of the selected session</Heading>
      <SessionData
        empty="The selected session did not run a journey."
        load={(sessionId) => call("scenarios.result", { sessionId })}
      >
        {(result) => <Result result={result} />}
      </SessionData>
    </Panel>
  );
}
