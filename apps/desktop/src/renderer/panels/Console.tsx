import type { DebugEntry } from "@lagball/contracts";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { call } from "../api.ts";
import { attempt, showSource, useDebug } from "../debug.ts";
import { FixWithAi } from "../shell/AiFix.tsx";
import { keyed } from "../ui.tsx";
import { DebugPanel } from "./DebugPanel.tsx";
import { Remote } from "./RemoteValues.tsx";

const SHOWN = 300;
const TONE: Record<DebugEntry["level"], string> = {
  error: "text-(--danger) bg-(--danger)/6",
  warning: "text-(--warning) bg-(--warning)/6",
  info: "",
  debug: "text-(--muted)",
};
const MARK: Record<DebugEntry["kind"], string> = {
  input: ">",
  result: "<",
  log: "",
  exception: "uncaught",
  browser: "browser",
};

function Entry({ entry }: { entry: DebugEntry }) {
  const { place, level, kind } = entry;
  const tag = MARK[kind] || (level === "info" ? "" : level);
  return (
    <li className={`flex items-start gap-2 border-b border-(--line) px-3 py-1 ${TONE[level]}`}>
      <span className="mono w-[62px] shrink-0 text-(--muted)">{tag}</span>
      <span className="flex min-w-0 flex-1 flex-wrap gap-x-2">
        {keyed(entry.values, (v) => v.text).map(({ key, item }) => (
          <Remote key={key} value={item} />
        ))}
      </span>
      {place && (
        <button
          type="button"
          className="quiet mono min-h-0! max-w-[260px] shrink-0 truncate p-0! text-(--muted)!"
          title={place.url}
          onClick={() => showSource(place)}
        >
          {place.url.split("/").at(-1) || place.url}:{place.line + 1}
        </button>
      )}
    </li>
  );
}

function Prompt({ frame }: { frame: { id: string; name: string } | null }) {
  const history = useDebug((s) => s.history);
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  function run() {
    const expression = text.trim();
    if (!expression) return;
    useDebug.setState({ history: [...history.filter((h) => h !== expression), expression].slice(-100) });
    setText("");
    setAt(0);
    void attempt(call("debug.evaluate", { expression, frameId: frame?.id ?? null }));
  }
  function onKey(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      run();
      return;
    }
    const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    // Inside a longer text the arrows move the cursor.
    if (!step || text.includes("\n")) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(history.length, at + step));
    setAt(next);
    setText(next ? (history.at(-next) ?? "") : "");
  }
  return (
    <div className="flex items-start gap-2 border-t border-(--line) p-2">
      <textarea
        aria-label="JavaScript to run in the page"
        className="mono flex-1"
        rows={Math.min(8, text.split("\n").length)}
        spellCheck={false}
        placeholder={
          frame ? `Runs in ${frame.name}, where the page is paused` : "Runs in the page. Shift+Enter adds a line"
        }
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKey}
      />
      <button type="button" className="primary" disabled={!text.trim()} onClick={run}>
        Run
      </button>
    </div>
  );
}

export function Console() {
  const { entries, dropped, frameId } = useDebug();
  const [level, setLevel] = useState("");
  const [search, setSearch] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const follow = useRef(true);
  const needle = search.toLowerCase();
  const matching = entries.filter(
    (e) => (!level || e.level === level) && (!needle || e.values.some((v) => v.text.toLowerCase().includes(needle))),
  );
  const shown = matching.slice(-SHOWN);
  const last = shown.at(-1)?.id;
  // The newest entry stays in view until the user scrolls up.
  useEffect(() => {
    if (last && follow.current) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last]);
  return (
    <DebugPanel view="console">
      {({ paused }) => (
        <div className="flex h-full flex-col">
          <div className="flex flex-wrap items-center gap-2 px-3 py-1.5">
            <input
              type="search"
              aria-label="Search the console"
              placeholder="Search messages"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select aria-label="Filter by level" value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="">All levels</option>
              <option value="error">Errors</option>
              <option value="warning">Warnings</option>
              <option value="info">Info</option>
              <option value="debug">Debug</option>
            </select>
            <span className="text-(--muted)">
              {matching.length > shown.length ? `Last ${shown.length} of ${matching.length}` : `${matching.length}`}{" "}
              messages{dropped ? `, ${dropped} lost because the page wrote too fast` : ""}
            </span>
            <span className="ml-auto">
              <FixWithAi view="console" live />
            </span>
            <button
              type="button"
              onClick={() => {
                useDebug.setState({ entries: [], dropped: 0 });
                void attempt(call("debug.clearConsole", {}));
              }}
            >
              Clear
            </button>
          </div>
          <ul
            ref={list}
            aria-label="Console messages"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable list must be reachable by keyboard
            tabIndex={0}
            className="m-0 min-h-0 flex-1 list-none overflow-auto border-t border-(--line) p-0"
            onScroll={({ currentTarget: el }) => {
              follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 30;
            }}
          >
            {shown.map((entry) => (
              <Entry key={entry.id} entry={entry} />
            ))}
          </ul>
          <Prompt frame={paused?.frames.find((f) => f.id === frameId) ?? paused?.frames[0] ?? null} />
        </div>
      )}
    </DebugPanel>
  );
}
