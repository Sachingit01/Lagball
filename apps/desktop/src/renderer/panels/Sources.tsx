// Scripts and their original files, breakpoints, and the state of the page while it is paused.
import type { Breakpoint, DebugScript, DebugState } from "@lagball/contracts";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState } from "react";
import { call } from "../api.ts";
import { attempt, type OpenSource, showSource, useDebug, useVersioned } from "../debug.ts";
import { Empty, ErrorText, Field, Heading, Note, useLoad } from "../ui.tsx";
import { DebugPanel } from "./DebugPanel.tsx";
import { Remote } from "./RemoteValues.tsx";

const ROW = 19;
/** A minified file can be one line of a megabyte, which no text layout survives. */
const MAX_LINE = 2_000;

const fileName = (url: string) => url.split("/").at(-1) || url;

function Originals({ script, open }: { script: DebugScript; open: OpenSource | null }) {
  const { data, error } = useLoad(`originals ${script.id}`, () => call("sources.originals", { scriptId: script.id }));
  if (error) return <ErrorText>{error}</ErrorText>;
  return (
    <ul className="m-0 list-none p-0 pl-4">
      {data?.map((file) => (
        <li key={file}>
          <button
            type="button"
            className="quiet mono w-full justify-start! truncate"
            title={file}
            aria-current={open?.url === script.url && open.file === file ? "true" : undefined}
            onClick={() => useDebug.setState({ source: { url: script.url, line: null, file } })}
          >
            {file}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Files({ scripts }: { scripts: readonly DebugScript[] }) {
  const source = useDebug((s) => s.source);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (url: string) =>
    setOpen((last) => {
      const next = new Set(last);
      if (!next.delete(url)) next.add(url);
      return next;
    });
  const shown = scripts.filter((s) => s.url.toLowerCase().includes(filter.toLowerCase()));
  return (
    <nav aria-label="Files" className="flex min-h-0 flex-col overflow-auto border-r border-(--line) p-2">
      <input
        type="search"
        aria-label="Filter files"
        placeholder="Filter files"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <ul className="m-0 list-none p-0 pt-1">
        {shown.map((script) => {
          const label = `${fileName(script.url)}${script.startLine ? ` (line ${script.startLine + 1})` : ""}`;
          const current = source?.url === script.url && source.file === null;
          return (
            <li key={script.id}>
              <div className="flex">
                <button
                  type="button"
                  className="quiet mono min-w-0 flex-1 justify-start!"
                  title={script.url}
                  aria-current={current ? "true" : undefined}
                  onClick={() => useDebug.setState({ source: { url: script.url, line: script.startLine, file: null } })}
                >
                  <span className="truncate">{label}</span>
                </button>
                {script.hasMap && (
                  <button
                    type="button"
                    className="quiet"
                    aria-label={`Original files of ${fileName(script.url)}`}
                    aria-expanded={open.has(script.url)}
                    onClick={() => toggle(script.url)}
                  >
                    {open.has(script.url) ? "▾" : "▸"} map
                  </button>
                )}
              </div>
              {open.has(script.url) && <Originals script={script} open={source} />}
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <Note>No script with an address is loaded.</Note>}
    </nav>
  );
}

function Code({
  script,
  source,
  breakpoints,
  pausedLine,
  condition,
}: {
  script: DebugScript;
  source: OpenSource;
  breakpoints: readonly Breakpoint[];
  pausedLine: number | null;
  condition: string;
}) {
  const { file, line: target } = source;
  const { data, error } = useLoad(`text ${script.id} ${file}`, () =>
    call("sources.text", { scriptId: script.id, file }),
  );
  const lines = useMemo(() => data?.text.split("\n") ?? [], [data]);
  const scroller = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: lines.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW,
    overscan: 20,
  });
  const first = data?.startLine ?? 0;
  const wanted = pausedLine ?? target;
  useEffect(() => {
    if (wanted !== null && lines.length) virtual.scrollToIndex(wanted - first, { align: "center" });
  }, [wanted, first, lines, virtual]);
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return <Note>Loading…</Note>;

  const marks = new Map(
    breakpoints.flatMap((b): [number, Breakpoint][] => {
      if (b.url !== script.url) return [];
      if (file === null) return [[b.line, b]];
      return b.original?.file === file ? [[b.original.line, b]] : [];
    }),
  );
  const toggle = (line: number) => {
    const known = marks.get(line);
    const work = known
      ? call("breakpoints.remove", { id: known.id })
      : call("breakpoints.add", { scriptId: script.id, file, line, condition });
    void attempt(work);
  };
  return (
    <section
      ref={scroller}
      aria-label={`Source of ${file ?? fileName(script.url)}`}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable text must be reachable by keyboard
      tabIndex={0}
      className="mono h-full overflow-auto"
    >
      <div className="relative min-w-max" style={{ height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map((item) => {
          const line = first + item.index;
          const text = lines[item.index] ?? "";
          const mark = marks.get(line);
          return (
            <div
              key={item.key}
              aria-current={line === pausedLine ? "step" : undefined}
              className={`absolute flex w-full whitespace-pre ${line === pausedLine ? "bg-(--warning)/18 font-semibold" : "hover:bg-(--text)/4"}`}
              style={{ height: ROW, transform: `translateY(${item.start}px)` }}
            >
              <button
                type="button"
                aria-pressed={mark !== undefined}
                aria-label={`Breakpoint on line ${line + 1}`}
                title={mark?.condition ? `Stops when ${mark.condition}` : "Stop here"}
                className="min-h-0! w-14 shrink-0 justify-end! rounded-none! border-0! py-0! pr-2! text-(--muted)"
                onClick={() => toggle(line)}
              >
                {mark && (
                  <span aria-hidden="true" className="text-(--danger)">
                    ●
                  </span>
                )}
                {line + 1}
              </button>
              <span className="pl-3">
                {text.slice(0, MAX_LINE)}
                {text.length > MAX_LINE && (
                  <span className="text-(--warning)"> … {text.length - MAX_LINE} more characters on this line</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

const STEPS = [
  ["resume", "Resume"],
  ["over", "Step over"],
  ["into", "Step into"],
  ["out", "Step out"],
] as const;

function Paused({ paused }: { paused: NonNullable<DebugState["paused"]> }) {
  const frameId = useDebug((s) => s.frameId) ?? paused.frames[0]?.id;
  const frame = paused.frames.find((f) => f.id === frameId);
  return (
    <>
      <p role="status" className="m-0 px-4 pt-3 text-(--warning)">
        Paused: {paused.reason} {paused.detail}
      </p>
      <Heading>Call stack</Heading>
      <ul aria-label="Call stack" className="m-0 list-none px-2">
        {paused.frames.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              className="quiet w-full justify-between!"
              aria-current={f.id === frameId ? "true" : undefined}
              onClick={() => {
                useDebug.setState({ frameId: f.id });
                showSource(f.place, f.original);
              }}
            >
              <span className={f.id === frameId ? "font-semibold" : ""}>{f.name}</span>
              <span className="mono truncate text-(--muted)">
                {fileName(f.original?.file ?? f.place.url) || "console"}:{(f.original?.line ?? f.place.line) + 1}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Heading>Scope</Heading>
      <ul aria-label="Scope" className="m-0 list-none px-4">
        {frame?.scopes.map((scope) => (
          <li key={scope.value.objectId ?? scope.type}>
            <Remote name={`${scope.type}${scope.name ? ` ${scope.name}` : ""}`} value={scope.value} />
          </li>
        ))}
      </ul>
    </>
  );
}

function Control({
  state,
  condition,
  setCondition,
}: {
  state: DebugState;
  condition: string;
  setCondition: (text: string) => void;
}) {
  const { paused, breakpoints, pauseOn } = state;
  const step = (action: "pause" | (typeof STEPS)[number][0]) => attempt(call("debugger.control", { action }));
  return (
    <div className="min-h-0 overflow-auto border-l border-(--line) pb-4 @max-[780px]:col-span-2 @max-[780px]:border-t @max-[780px]:border-l-0">
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields */}
      <div className="flex flex-wrap gap-1 px-3 pt-2" role="group" aria-label="Execution">
        <button type="button" disabled={paused !== null} onClick={() => void step("pause")}>
          Pause
        </button>
        {STEPS.map(([action, label]) => (
          <button key={action} type="button" disabled={!paused} onClick={() => void step(action)}>
            {label}
          </button>
        ))}
      </div>
      {paused && <Paused paused={paused} />}
      <div className="flex flex-col gap-3 px-4 pt-3">
        <Field label="Pause on exceptions">
          <select
            value={pauseOn}
            onChange={(e) => void attempt(call("debugger.pauseOn", { mode: e.target.value as DebugState["pauseOn"] }))}
          >
            <option value="none">Never</option>
            <option value="uncaught">Uncaught only</option>
            <option value="all">All</option>
          </select>
        </Field>
        <Field label="Condition for the next breakpoint (optional)">
          <input
            className="mono"
            placeholder="for example items.length > 10"
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
          />
        </Field>
      </div>
      <Heading>Breakpoints ({breakpoints.length})</Heading>
      {breakpoints.length === 0 && <Note>Choose a line number to stop there.</Note>}
      <ul aria-label="Breakpoints" className="m-0 list-none px-2">
        {breakpoints.map((b) => {
          const line = (b.original?.line ?? b.line) + 1;
          const name = `${b.original ? b.original.file : fileName(b.url)}:${line}`;
          return (
            <li key={b.id} className="flex items-center gap-1">
              <button
                type="button"
                className="quiet mono min-w-0 flex-1 justify-start! truncate"
                onClick={() => showSource({ url: b.url, line: b.line, column: 0 }, b.original)}
              >
                {name}
                {b.condition && ` if ${b.condition}`}
                {!b.bound && " (script not loaded)"}
              </button>
              <button
                type="button"
                className="quiet"
                aria-label={`Remove breakpoint ${name}`}
                onClick={() => void attempt(call("breakpoints.remove", { id: b.id }))}
              >
                Remove
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Body({ state }: { state: DebugState }) {
  const { source, frameId } = useDebug();
  const [condition, setCondition] = useState("");
  const { data: scripts, error } = useVersioned("scripts", state.scriptsVersion, () => call("sources.list", {}));
  const frame = state.paused?.frames.find((f) => f.id === frameId) ?? state.paused?.frames[0];
  const { url, line } = frame?.place ?? {};
  const { file = null, line: originalLine } = frame?.original ?? {};
  // A new pause shows its place, first in the generated file and then, once the map has loaded, in the original.
  // biome-ignore lint/correctness/useExhaustiveDependencies: another frame at the same place is shown again
  useEffect(() => {
    if (url !== undefined) useDebug.setState({ source: { url, line: originalLine ?? line ?? null, file } });
  }, [frame?.id, url, line, file, originalLine]);

  const own = scripts?.filter((s) => s.url === source?.url) ?? [];
  // Several scripts of one document share its address and differ by their first line.
  const script =
    source?.file === null
      ? (own.findLast((s) => s.startLine <= (source.line ?? 0)) ?? own[0])
      : (own.find((s) => s.hasMap) ?? own[0]);
  const shown = frame && source && frame.place.url === source.url && (frame.original?.file ?? null) === source.file;
  return (
    <div className="@container h-full">
      <div className="grid h-full grid-cols-[minmax(130px,1fr)_minmax(0,2.4fr)] grid-rows-[minmax(0,3fr)_minmax(0,2fr)] @min-[780px]:grid-cols-[minmax(170px,1fr)_minmax(0,3fr)_minmax(230px,1.3fr)] @min-[780px]:grid-rows-1">
        {scripts ? <Files scripts={scripts} /> : <Note>{error || "Loading…"}</Note>}
        <div className="min-h-0 min-w-0">
          {source && script ? (
            <Code
              key={`${script.id}${source.file}`}
              script={script}
              source={source}
              breakpoints={state.breakpoints}
              pausedLine={shown ? (frame.original?.line ?? frame.place.line) : null}
              condition={condition}
            />
          ) : source ? (
            <Empty>
              {source.url
                ? `${fileName(source.url)} is not among the loaded scripts.`
                : "This code has no file of its own. It was run from the console or created by a script."}
            </Empty>
          ) : (
            <Empty icon="sources" title="No file open">
              Select a file. Choose a line number in it to stop there.
            </Empty>
          )}
        </div>
        <Control state={state} condition={condition} setCondition={setCondition} />
      </div>
    </div>
  );
}

export const Sources = () => <DebugPanel view="sources">{(state) => <Body state={state} />}</DebugPanel>;
