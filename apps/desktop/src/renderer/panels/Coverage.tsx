import type { CoverageEntry, CoverageView } from "@lagball/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { FixWithAi } from "../shell/AiFix.tsx";
import { useStore } from "../store.ts";
import {
  bytes,
  DataTable,
  ErrorText,
  FilePicker,
  Heading,
  Loading,
  Note,
  Panel,
  SessionData,
  useLoad,
} from "../ui.tsx";
import { Bar, Ring } from "../viz.tsx";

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
  if (!data) return <Loading />;
  const to = Math.min(data.text.length, from + VIEW_UNITS);
  return (
    <>
      <div className="flex items-center gap-2 px-4 py-1">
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
      <pre className="mono card m-4 max-h-96 overflow-auto p-3 whitespace-pre-wrap break-all">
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
  const total = (kind: CoverageEntry["kind"]) =>
    view.entries
      .filter((e) => e.kind === kind)
      .reduce((sum, e) => ({ all: sum.all + e.units, used: sum.used + e.usedUnits }), { all: 0, used: 0 });
  return (
    <>
      <div className="flex flex-wrap gap-2.5 p-4">
        {(["js", "css"] as const).map((kind) => {
          const { all, used } = total(kind);
          return (
            all > 0 && (
              <div key={kind} className="card flex items-center gap-4 p-4 pr-7">
                <Ring share={used / all} tone="network" size={72}>
                  {Math.round((used / all) * 100)}%
                </Ring>
                <div>
                  <h3 className="title m-0 text-[14px]">{kind === "js" ? "JavaScript used" : "CSS used"}</h3>
                  <p className="m-0 text-(--muted)">{(all - used).toLocaleString()} characters did not run</p>
                </div>
              </div>
            )
          );
        })}
      </div>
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
              className="link mono break-all"
              aria-pressed={e.id === id}
              onClick={() => setId(e.id)}
            >
              {e.url}
            </button>,
            e.kind,
            e.units.toLocaleString(),
            bytes(e.utf8Bytes),
            <Bar key="used" value={e.usedUnits} max={e.units}>
              {percent(e.usedUnits, e.units)}
            </Bar>,
          ],
        }))}
      />
      {entry && (
        <section aria-label="Selected file">
          <Heading>{entry.url}</Heading>
          {entry.hasSource ? (
            <>
              <Source key={entry.id} sessionId={sessionId} entry={entry} />
              <div className="px-4 pb-2">
                <FilePicker
                  label="Attach a local source map for this file (Lagball never downloads one)"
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
    <Panel view="coverage" actions={<FixWithAi view="coverage" />}>
      <SessionData
        empty="No coverage in this session. Record with the Coverage mode."
        load={(sessionId) => call("coverage.get", { sessionId })}
      >
        {(view, sessionId) => <Explorer key={sessionId} sessionId={sessionId} initial={view} />}
      </SessionData>
    </Panel>
  );
}
