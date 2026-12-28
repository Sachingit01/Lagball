import type { HeapDiff, HeapView } from "@pulse/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { useActiveSession, useStore } from "../store.ts";
import { bytes, DataTable, ErrorText, Field, Heading, LineChart, Note, Panel, SessionData, useLoad } from "../ui.tsx";

const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "-" : ""}${bytes(Math.abs(value))}`;

function Capture() {
  const active = useActiveSession();
  const { capture, note, report } = useStore();
  const [forceGc, setForceGc] = useState(true);
  const [busy, setBusy] = useState(false);
  const ready = active?.state === "recording" && capture.mode === "memory";
  function take() {
    if (!active) return;
    setBusy(true);
    call("heap.capture", { sessionId: active.id, forceGc })
      .then(({ name }) => note(`Saved ${name}`), report)
      .finally(() => setBusy(false));
  }
  return (
    <div className="flex flex-wrap items-center gap-3 px-3 py-2">
      <button type="button" className="primary" disabled={!ready || busy} onClick={take}>
        {busy ? "Taking snapshot…" : "Take heap snapshot"}
      </button>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={forceGc} onChange={(e) => setForceGc(e.target.checked)} />
        Force garbage collection first
      </label>
      {!ready && <span className="text-(--muted)">Available while a Memory mode recording runs.</span>}
    </div>
  );
}

function Objects({ sessionId, name, constructorName }: { sessionId: string; name: string; constructorName: string }) {
  const [objectId, setObjectId] = useState<number | null>(null);
  const objects = useLoad(`${sessionId}${name}${constructorName}`, () =>
    call("heap.objects", { sessionId, name, constructorName }),
  );
  const path = useLoad(`${sessionId}${name}${objectId}`, async () =>
    objectId === null ? null : call("heap.path", { sessionId, name, objectId }),
  );
  return (
    <section aria-label={`Objects of ${constructorName}`} className="border-t border-(--line)">
      <Heading>{constructorName}: largest objects by retained size</Heading>
      {objects.error && <ErrorText>{objects.error}</ErrorText>}
      <div className="max-h-64 overflow-auto">
        <DataTable
          label={`${constructorName} objects`}
          heads={["Object", "Type", "Shallow", "Retained", "Detached"]}
          empty={objects.data ? "No objects." : "Loading…"}
          rows={(objects.data ?? []).map((o) => ({
            key: String(o.id),
            selected: o.id === objectId,
            cells: [
              <button key="pick" type="button" aria-pressed={o.id === objectId} onClick={() => setObjectId(o.id)}>
                {o.name} @{o.id}
              </button>,
              o.type,
              bytes(o.shallowBytes),
              bytes(o.retainedBytes),
              o.detached ? "yes" : "",
            ],
          }))}
        />
      </div>
      {path.error && <ErrorText>{path.error}</ErrorText>}
      {path.data && (
        <>
          <Heading>What keeps @{objectId} alive (shortest path from the root)</Heading>
          <ol className="mono m-0 px-8 py-2">
            {path.data.map((p) => (
              <li key={p.object.id}>
                <span className="text-(--muted)">{p.via} →</span> {p.object.name} @{p.object.id}, retains{" "}
                {bytes(p.object.retainedBytes)}
              </li>
            ))}
          </ol>
          {path.data.length === 0 && <Note>Only weak references lead here, so it can be collected.</Note>}
        </>
      )}
    </section>
  );
}

function Snapshot({ sessionId, heap }: { sessionId: string; heap: HeapView }) {
  const [group, setGroup] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const pick = (name: string, label = name) => (
    <button type="button" className="text-left" aria-pressed={group === name} onClick={() => setGroup(name)}>
      {label}
    </button>
  );
  const rows = heap.groups.filter((g) => g.constructorName.toLowerCase().includes(filter.toLowerCase()));
  return (
    <>
      <Note>
        {heap.nodes.toLocaleString()} objects, {heap.edges.toLocaleString()} references, {bytes(heap.totalBytes)} in the
        JavaScript heap. This is not the memory of the whole browser process.
      </Note>
      <Heading>Constructors</Heading>
      <div className="px-3 pb-2">
        <input
          type="search"
          aria-label="Filter constructors"
          placeholder="Filter constructors"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <div className="max-h-96 overflow-auto">
        <DataTable
          label="Constructors"
          heads={["Constructor", "Objects", "Shallow total", "Largest retained by one"]}
          empty="No constructor matches."
          rows={rows.map((g) => ({
            key: g.constructorName,
            selected: g.constructorName === group,
            cells: [pick(g.constructorName), g.count, bytes(g.shallowBytes), bytes(g.largestRetainedBytes)],
          }))}
        />
      </div>
      {group !== null && (
        <Objects key={`${heap.name}${group}`} sessionId={sessionId} name={heap.name} constructorName={group} />
      )}
      <Heading>Detached DOM nodes ({heap.detached.length})</Heading>
      <DataTable
        label="Detached DOM nodes"
        heads={["Node", "Retained"]}
        empty="V8 marked no node as detached."
        rows={heap.detached.map((o) => ({
          key: String(o.id),
          cells: [pick(o.name, `${o.name} @${o.id}`), bytes(o.retainedBytes)],
        }))}
      />
    </>
  );
}

function Growth({ diff }: { diff: HeapDiff }) {
  return (
    <>
      <Note>
        Heap change: {signed(diff.bytes)}. Growth can be a cache or intended state. It is a suspected leak only when it
        repeats with every round of the same actions and nothing should keep the objects.
      </Note>
      <DataTable
        label="Snapshot comparison"
        heads={["Constructor", "Objects", "Size", "New objects"]}
        empty="No difference."
        rows={diff.groups.map((g) => ({
          key: g.constructorName,
          cells: [
            g.constructorName,
            `${g.countDelta > 0 ? "+" : ""}${g.countDelta}`,
            signed(g.bytesDelta),
            g.newObjects,
          ],
        }))}
      />
    </>
  );
}

function Snapshots({ sessionId, files }: { sessionId: string; files: readonly { name: string; bytes: number }[] }) {
  const [name, setName] = useState(files.at(-1)?.name ?? "");
  const [before, setBefore] = useState("");
  const heap = useLoad(`${sessionId}${name}`, async () => (name ? call("heap.analyze", { sessionId, name }) : null));
  const diff = useLoad(`${sessionId}${before}${name}`, async () =>
    before && before !== name ? call("heap.compare", { sessionId, before, after: name }) : null,
  );
  const options = files.map((f) => (
    <option key={f.name} value={f.name}>
      {f.name} ({bytes(f.bytes)})
    </option>
  ));
  return (
    <>
      <div className="flex flex-wrap gap-3 px-3">
        <Field label="Snapshot">
          <select value={name} onChange={(e) => setName(e.target.value)}>
            {options}
          </select>
        </Field>
        <Field label="Compare with earlier snapshot">
          <select value={before} onChange={(e) => setBefore(e.target.value)}>
            <option value="">None</option>
            {options}
          </select>
        </Field>
      </div>
      {[heap.error, diff.error].filter(Boolean).map((e) => (
        <ErrorText key={e}>{e}</ErrorText>
      ))}
      {diff.data && <Growth diff={diff.data} />}
      {heap.data ? (
        <Snapshot sessionId={sessionId} heap={heap.data} />
      ) : (
        !heap.error && <Note>Analyzing snapshot…</Note>
      )}
    </>
  );
}

export function Memory() {
  return (
    <Panel title="Memory">
      <Capture />
      <Note>
        A snapshot pauses the page and contains everything it had in memory, which can include passwords and personal
        data. It stays on this machine, is limited to 256 MB, is never exported, and is deleted with its session.
      </Note>
      <SessionData
        empty=""
        load={async (sessionId) => {
          const [telemetry, files, allocations] = await Promise.all([
            call("telemetry.get", { sessionId }),
            call("heap.list", { sessionId }),
            call("heap.allocations", { sessionId }),
          ]);
          const points = (telemetry?.samples ?? [])
            .filter((s) => s.name === "js-heap-used")
            .map((s) => ({ x: s.t, y: s.value }));
          return { points, files, allocations };
        }}
      >
        {({ points, files, allocations }, sessionId) => (
          <>
            {points.length > 1 && <LineChart label="JavaScript heap in use" points={points} format={(v) => bytes(v)} />}
            {files.length ? (
              <Snapshots key={sessionId} sessionId={sessionId} files={files} />
            ) : (
              <Note>No heap snapshot in this session. Use the Memory mode, by hand or with a journey.</Note>
            )}
            {allocations && (
              <>
                <Heading>Allocations still alive at the end (estimated from samples)</Heading>
                <DataTable
                  label="Allocation sites"
                  heads={["Function", "File", "Live size"]}
                  rows={allocations.map((a) => ({
                    key: `${a.name}${a.url}${a.line}`,
                    cells: [
                      a.name,
                      <span key="file" className="mono break-all">
                        {a.url ? `${a.url}:${a.line + 1}` : "(browser)"}
                      </span>,
                      bytes(a.liveBytes),
                    ],
                  }))}
                />
              </>
            )}
          </>
        )}
      </SessionData>
    </Panel>
  );
}
