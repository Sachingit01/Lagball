import type { CoverageEntry, CoverageView } from "@pulse/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { useStore } from "../store.ts";
import { bytes, DataTable, ErrorText, FilePicker, Heading, Note, Panel, SessionData, useLoad } from "../ui.tsx";

const percent = (used: number, all: number) => (all ? `${((used / all) * 100).toFixed(1)}%` : "n/a");
const VIEW_UNITS = 60_000;

/** Splits the visible part of the text at the borders of the used ranges. */
export function segments(text: string, used: CoverageEntry["used"], from: number, to: number) {
  const out: { start: number; text: string; used: boolean }[] = [];
  let at = from;
  const push = (end: number, isUsed: boolean) => {
    if (end > at) out.push({ start: at, text: text.slice(at, end), used: isUsed });
    at = Math.max(at, end);
  };
  for (const [start, end] of used) {
    if (end <= from) continue;
    if (start >= to) break;
    push(Math.min(to, start), false);
    push(Math.min(to, end), true);
  }
  push(to, false);
  return out;
}

function Source({ sessionId, entry }: { sessionId: string; entry: CoverageEntry }) {
  const [from, setFrom] = useState(0);
  const { data, error } = useLoad(`${sessionId}${entry.id}`, () =>
    call("coverage.source", { sessionId, id: entry.id }),
  );
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return <Note>Loading…</Note>;
  const to = Math.min(data.text.length, from + VIEW_UNITS);
  return (
    <>
      <div className="flex items-center gap-2 px-3 py-1">
        <span>
          Characters {from.toLocaleString()} to {to.toLocaleString()} of {data.text.length.toLocaleString()}. Code that
          did not run is struck through.
        </span>
        <button type="button" disabled={from === 0} onClick={() => setFrom(Math.max(0, from - VIEW_UNITS))}>
          Previous
        </button>
        <button type="button" disabled={to === data.text.length} onClick={() => setFrom(to)}>
          Next
        </button>
      </div>
      <pre className="mono m-3 max-h-96 overflow-auto border border-(--line) p-2 whitespace-pre-wrap break-all">
        {segments(data.text, entry.used, from, to).map((s) =>
          s.used ? (
            <span key={s.start}>{s.text}</span>
          ) : (
            <del key={s.start} className="text-(--danger)">
              {s.text}
            </del>
          ),
        )}
      </pre>
    </>
  );
}

function Explorer({ sessionId, initial }: { sessionId: string; initial: CoverageView }) {
  const report = useStore((s) => s.report);
  const [view, setView] = useState(initial);
  const [id, setId] = useState<string | null>(null);
  const entry = view.entries.find((e) => e.id === id);
  const importMap = async (file: File) => {
    try {
      setView(await call("coverage.importMap", { sessionId, id: id ?? "", map: await file.text() }));
    } catch (error) {
      report(error);
    }
  };
  return (
    <>
      <DataTable
        label="Coverage by file"
        heads={["File", "Kind", "Characters", "UTF-8 size", "Used in this scenario"]}
        empty="No script or stylesheet with a URL was alive at the end of the recording."
        rows={view.entries.map((e) => ({
          key: e.id,
          selected: e.id === id,
          cells: [
            <button
              key="pick"
              type="button"
              className="mono break-all text-left"
              aria-pressed={e.id === id}
              onClick={() => setId(e.id)}
            >
              {e.url}
            </button>,
            e.kind,
            e.units.toLocaleString(),
            bytes(e.utf8Bytes),
            <span key="used" className="flex items-center gap-2">
              <meter className="w-20" aria-label="Used" min={0} max={Math.max(1, e.units)} value={e.usedUnits} />
              {percent(e.usedUnits, e.units)}
            </span>,
          ],
        }))}
      />
      {entry && (
        <section aria-label="Selected file">
          <Heading>{entry.url}</Heading>
          {entry.hasSource ? (
            <>
              <Source key={entry.id} sessionId={sessionId} entry={entry} />
              <div className="px-3">
                <FilePicker
                  label="Attach a local source map for this file (PULSE never downloads one)"
                  accept=".map,.json"
                  onPick={(file) => void importMap(file)}
                />
              </div>
            </>
          ) : (
            <Note>
              Source text was not kept. Turn on "Keep source text with coverage" to view it or attach a source map.
            </Note>
          )}
          {entry.originals && (
            <DataTable
              label="Original files"
              heads={["Original file", "Generated characters", "Used"]}
              rows={entry.originals.map((o) => ({
                key: o.source,
                cells: [
                  <span key="source" className="mono break-all">
                    {o.source}
                  </span>,
                  o.units.toLocaleString(),
                  percent(o.usedUnits, o.units),
                ],
              }))}
            />
          )}
        </section>
      )}
      <Note>{view.limitations.join(" ")}</Note>
    </>
  );
}

export function Coverage() {
  return (
    <Panel title="Coverage">
      <SessionData
        empty="No coverage in this session. Record with the Coverage mode."
        load={(sessionId) => call("coverage.get", { sessionId })}
      >
        {(view, sessionId) => <Explorer key={sessionId} sessionId={sessionId} initial={view} />}
      </SessionData>
    </Panel>
  );
}
