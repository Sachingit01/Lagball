// Chooses the baseline and candidate sessions that Compare, Budgets and Reports share.
import { useMemo, useState } from "react";
import { conditionKey, sessionName } from "../sessions.ts";
import { isActive, useStore } from "../store.ts";
import { DataTable, Empty } from "../ui.tsx";
import { openPanel } from "../workspace.tsx";

type Side = "baselineIds" | "candidateIds";

export function SessionPicker() {
  const { sessions, baselineIds, candidateIds } = useStore();
  const [filter, setFilter] = useState("");
  const finished = sessions.filter((s) => !isActive(s) && s.state !== "cancelled");
  const reference = finished.find((s) => s.id === (baselineIds[0] ?? candidateIds[0]));
  const rows = useMemo(() => {
    const needle = filter.toLowerCase();
    return finished
      .filter((s) => `${sessionName(s)} ${Object.values(s.conditions ?? {}).join(" ")}`.toLowerCase().includes(needle))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [finished, filter]);
  const toggle = (side: Side, id: string) => {
    const state = useStore.getState();
    const other: Side = side === "baselineIds" ? "candidateIds" : "baselineIds";
    const on = state[side].includes(id);
    useStore.setState({
      [side]: on ? state[side].filter((x) => x !== id) : [...state[side], id],
      [other]: state[other].filter((x) => x !== id),
    });
  };
  if (!finished.length)
    return (
      <Empty
        icon="sessions"
        title="No finished sessions"
        action={{ label: "Set up a recording", run: () => openPanel("record") }}
      >
        No finished sessions in this project yet. Record the page before and after a change, then choose both here.
      </Empty>
    );
  const box = (side: Side, chosen: readonly string[], id: string, name: string) => (
    <input
      type="checkbox"
      aria-label={`${side === "baselineIds" ? "Baseline" : "Candidate"}: ${name}`}
      checked={chosen.includes(id)}
      onChange={() => toggle(side, id)}
    />
  );
  return (
    <details open className="card m-4 mb-0 px-4 py-3">
      <summary>
        <span className="font-semibold">Sessions:</span> {baselineIds.length} baseline, {candidateIds.length} candidate
      </summary>
      <div className="flex flex-wrap gap-2 py-2">
        <input
          type="search"
          aria-label="Filter sessions"
          placeholder="Filter by label, release or setting"
          size={34}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button
          type="button"
          disabled={!finished.some((s) => s.pinned)}
          onClick={() => {
            const pinned = finished.filter((s) => s.pinned).map((s) => s.id);
            useStore.setState({ baselineIds: pinned, candidateIds: candidateIds.filter((id) => !pinned.includes(id)) });
          }}
        >
          Pinned as baseline
        </button>
        <button type="button" onClick={() => useStore.setState({ baselineIds: [], candidateIds: [] })}>
          Clear
        </button>
      </div>
      <div className="-mx-4 -mb-3 max-h-64 overflow-auto">
        <DataTable
          label="Sessions to compare"
          heads={["Baseline", "Candidate", "Session", "Same settings as the first choice"]}
          rows={rows.map((s) => ({
            key: s.id,
            cells: [
              box("baselineIds", baselineIds, s.id, sessionName(s)),
              box("candidateIds", candidateIds, s.id, sessionName(s)),
              `${s.pinned ? "Pinned: " : ""}${sessionName(s)}`,
              !reference || s.id === reference.id
                ? ""
                : conditionKey(s) === null
                  ? "unknown"
                  : conditionKey(s) === conditionKey(reference)
                    ? "yes"
                    : "no",
            ],
          }))}
        />
      </div>
    </details>
  );
}
