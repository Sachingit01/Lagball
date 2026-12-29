import { type CacheRow, cachingReport } from "@lagball/analysis";
import type { NetworkRequest } from "@lagball/contracts";
import { useVirtualizer } from "@tanstack/react-virtual";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { call, saveText } from "../api.ts";
import { attempt, useDebug, useVersioned } from "../debug.ts";
import { Icon } from "../icons.tsx";
import { FixWithAi } from "../shell/AiFix.tsx";
import { Split } from "../split.tsx";
import { useStore } from "../store.ts";
import {
  bytes,
  Canvas,
  DataTable,
  Empty,
  ErrorText,
  keyed,
  Loading,
  ms,
  Note,
  Panel,
  SessionData,
  useNarrow,
} from "../ui.tsx";
import { Bar, tokenOf } from "../viz.tsx";
import { PHASES, RequestDetail } from "./RequestDetail.tsx";

const ROW = 32;
const WIDTHS = ["28%", "72px", "116px", "116px", "84px", "124px", "80px", "auto"];

const SORTS = {
  start: (r: NetworkRequest) => r.startMs,
  url: (r: NetworkRequest) => r.url,
  status: (r: NetworkRequest) => r.status ?? 0,
  type: (r: NetworkRequest) => r.type,
  transfer: (r: NetworkRequest) => r.encodedBytes ?? -1,
  decoded: (r: NetworkRequest) => r.decodedBytes ?? -1,
  time: (r: NetworkRequest) => (r.endMs === null ? -1 : r.endMs - r.startMs),
};
type SortKey = keyof typeof SORTS;

const host = (url: string) => (URL.canParse(url) ? new URL(url).host : "");

function Waterfall({ request, total }: { request: NetworkRequest; total: number }) {
  return (
    <Canvas
      height={ROW - 13}
      label={`Starts ${ms(request.startMs)}, ${request.endMs === null ? "did not finish" : `ends ${ms(request.endMs)}`}`}
      draw={(context, width, height, color) => {
        const x = (time: number) => (time / total) * width;
        let at = request.startMs;
        context.fillStyle = color("network");
        context.globalAlpha = 0.35;
        context.fillRect(x(at), 6, Math.max(2, x((request.endMs ?? total) - at)), height - 12);
        context.globalAlpha = 1;
        for (const [phase, token] of PHASES) {
          const duration = request.phases?.[phase];
          if (duration === null || duration === undefined) continue;
          context.fillStyle = color(token);
          context.fillRect(x(at), 4, Math.max(1, x(duration)), height - 8);
          at += duration;
        }
      }}
    />
  );
}

/** Totals per host for the filtered rows. "First party" means the document's host. */
function Origins({ rows, firstParty }: { rows: readonly NetworkRequest[]; firstParty: string }) {
  const totals = new Map<string, { requests: number; failed: number; transfer: number; decoded: number }>();
  for (const r of rows) {
    const key = host(r.url) || "(data or unknown)";
    const total = totals.get(key) ?? { requests: 0, failed: 0, transfer: 0, decoded: 0 };
    total.requests++;
    total.failed += r.state === "failed" ? 1 : 0;
    total.transfer += r.encodedBytes ?? 0;
    total.decoded += r.decodedBytes ?? 0;
    totals.set(key, total);
  }
  return (
    <table aria-label="Totals by origin">
      <thead>
        <tr>
          <th>Host</th>
          <th>Party</th>
          <th>Requests</th>
          <th>Failed</th>
          <th>Transfer</th>
          <th>Decoded</th>
        </tr>
      </thead>
      <tbody>
        {[...totals]
          .sort((a, b) => b[1].transfer - a[1].transfer)
          .map(([name, t]) => (
            <tr key={name}>
              <td className="mono">{name}</td>
              <td>{name === firstParty ? "first" : "third"}</td>
              <td>{t.requests}</td>
              <td>{t.failed}</td>
              <td className="mono">{bytes(t.transfer)}</td>
              <td className="mono">{bytes(t.decoded)}</td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}

const REUSE: Record<CacheRow["reuse"], string> = {
  stored: "Reused without asking",
  checked: "Asks the server first",
  guessed: "Browser decides",
  "not-stored": "Never reused",
};
const duration = (seconds: number | null) => {
  if (seconds === null) return "not stated";
  const [size, unit] = seconds >= 86_400 ? [86_400, "days"] : seconds >= 3600 ? [3600, "hours"] : [1, "s"];
  return `${Math.round((seconds / size) * 10) / 10} ${unit}`;
};

/** What the headers allow, beside what the browser did in this session. */
function Caching({ rows }: { rows: readonly NetworkRequest[] }) {
  const report = useMemo(() => cachingReport(rows), [rows]);
  const costly = report.filter((r) => r.problem);
  const reused = report.filter((r) => r.request.cache !== null).length;
  return (
    <section aria-label="Caching" className="min-h-0 flex-1 overflow-auto border-t border-(--line)">
      <Note>
        {reused} of {report.length} responses came from a cache in this session. {costly.length} static files have
        headers that make repeat visits slower. This reads the headers and does not measure a repeat visit: record with
        a warm cache for that.
      </Note>
      <DataTable
        label="Caching by response"
        heads={["URL", "Headers allow", "Fresh for", "This session", "Decoded", "Repeat visits"]}
        empty="No successful GET response matches."
        rows={[...costly, ...report.filter((r) => !r.problem)].map((r) => ({
          key: r.request.id,
          cells: [
            <span key="u" className="mono break-all">
              {r.request.url}
            </span>,
            REUSE[r.reuse],
            duration(r.freshSec),
            r.request.cache ?? "network",
            bytes(r.request.decodedBytes),
            r.problem ?? "",
          ],
        }))}
      />
    </section>
  );
}

/** What the list adds up to. Choosing a type limits the list to it. */
function Summary({
  requests,
  rows,
  type,
  onType,
}: {
  requests: readonly NetworkRequest[];
  rows: readonly NetworkRequest[];
  type: string;
  onType: (type: string) => void;
}) {
  const sum = (pick: (r: NetworkRequest) => number | null) => rows.reduce((n, r) => n + (pick(r) ?? 0), 0);
  const totals = new Map<string, number>();
  for (const r of requests) totals.set(r.type, (totals.get(r.type) ?? 0) + (r.encodedBytes ?? 0));
  const all = [...totals].filter(([, size]) => size > 0).sort((a, b) => b[1] - a[1]);
  const failed = rows.filter((r) => r.state === "failed" || (r.status ?? 0) >= 400).length;
  const figure = (value: ReactNode, label: string, bad = false) => (
    <div>
      <div className={`figure text-[17px] ${bad ? "text-(--danger)" : ""}`}>{value}</div>
      <div className="text-[12px] text-(--muted)">{label}</div>
    </div>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-7 gap-y-2 px-4 pt-3 pb-1">
      {figure(rows.length, "requests")}
      {figure(bytes(sum((r) => r.encodedBytes)), "transferred")}
      {figure(bytes(sum((r) => r.decodedBytes)), "decoded")}
      {figure(failed, "failed", failed > 0)}
      <div className="flex min-w-[260px] flex-1 flex-col gap-1.5">
        <div aria-hidden="true" className="flex h-2.5 gap-0.5 overflow-hidden rounded-[4px]">
          {all.map(([name, size]) => (
            <span
              key={name}
              title={`${name}: ${bytes(size)}`}
              className={`min-w-0.5 ${type && type !== name ? "opacity-30" : ""}`}
              style={{ flex: `${size} 1 0`, background: `var(--${tokenOf(name)})` }}
            />
          ))}
        </div>
        <div className="flex flex-wrap gap-x-3.5">
          {all.slice(0, 6).map(([name, size]) => (
            <button
              key={name}
              type="button"
              className="link inline-flex! gap-1.5! text-[12px]"
              aria-label={`Show only ${name}, ${bytes(size)}`}
              aria-pressed={type === name}
              onClick={() => onType(type === name ? "" : name)}
            >
              <span
                aria-hidden="true"
                className="size-2 rounded-[2px]"
                style={{ background: `var(--${tokenOf(name)})` }}
              />
              {name}
              <span className="text-(--muted)">{bytes(size)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface TableProps {
  readonly requests: readonly NetworkRequest[];
  readonly selectedId: string | null;
  readonly onSelect: (request: NetworkRequest, total: number) => void;
  readonly actions: ReactNode;
  readonly details: (request: NetworkRequest) => ReactNode;
}
function Table({ requests, selectedId, onSelect, actions, details }: TableProps) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [byOrigin, setByOrigin] = useState(false);
  const [caching, setCaching] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; up: boolean }>({ key: "start", up: true });
  const scroller = useRef<HTMLDivElement>(null);

  const total = useMemo(() => Math.max(1, ...requests.map((r) => r.endMs ?? r.startMs)), [requests]);
  const types = useMemo(() => [...new Set(requests.map((r) => r.type))].sort(), [requests]);
  const firstParty = useMemo(() => host(requests.find((r) => r.type === "Document")?.url ?? ""), [requests]);
  const rows = useMemo(() => {
    const needle = search.toLowerCase();
    const value = SORTS[sort.key];
    return requests
      .filter(
        (r) =>
          (!type || r.type === type) &&
          (!needle || `${r.url} ${r.status} ${r.type} ${r.errorText ?? ""}`.toLowerCase().includes(needle)),
      )
      .sort((a, b) => (value(a) < value(b) ? -1 : value(a) > value(b) ? 1 : 0) * (sort.up ? 1 : -1));
  }, [requests, search, type, sort]);

  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW,
    overscan: 12,
  });
  const selected = requests.find((r) => r.id === selectedId);
  useEffect(() => {
    const at = rows.findIndex((r) => r.id === selectedId);
    if (at >= 0) virtual.scrollToIndex(at);
  }, [selectedId, rows, virtual]);

  function choose(row: NetworkRequest | undefined) {
    if (row) onSelect(row, total);
  }
  function onKey(event: React.KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const at = rows.findIndex((r) => r.id === selectedId);
    choose(rows[Math.max(0, Math.min(rows.length - 1, at + (event.key === "ArrowDown" ? 1 : -1)))]);
  }

  const [share, setShare] = useState(0.45);
  const { box, narrow } = useNarrow(800);
  // Beside the details the list keeps only what identifies a request.
  const compact = !narrow && selected !== undefined;
  const heaviest = useMemo(() => Math.max(1, ...requests.map((r) => r.encodedBytes ?? 0)), [requests]);
  const slowest = useMemo(
    () => Math.max(1, ...requests.map((r) => (r.endMs === null ? 0 : r.endMs - r.startMs))),
    [requests],
  );
  const header = (key: SortKey, label: string) => (
    <th aria-sort={sort.key === key ? (sort.up ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        className="border-0 bg-transparent p-0 text-left text-(--muted)"
        onClick={() => setSort({ key, up: sort.key === key ? !sort.up : true })}
      >
        {label}
        {sort.key === key ? (sort.up ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );
  const items = virtual.getVirtualItems();
  // Spacer rows stand in for everything outside the rendered window.
  const above = items[0]?.start ?? 0;
  const below = virtual.getTotalSize() - (items.at(-1)?.end ?? 0);

  return (
    <div ref={box} className="flex h-full flex-col overflow-auto">
      {/* A small pane gives the room to the request that is being read. */}
      {!(narrow && selected) && <Summary requests={requests} rows={rows} type={type} onType={setType} />}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2">
        <input
          type="search"
          aria-label="Search requests"
          placeholder="Search URL, status, type, error"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          size={32}
        />
        <select aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {types.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <span className="text-(--muted)">
          {rows.length} of {requests.length}, {rows.filter((r) => host(r.url) !== firstParty).length} from other hosts
        </span>
        <button type="button" aria-pressed={byOrigin} onClick={() => setByOrigin(!byOrigin)}>
          Group by origin
        </button>
        <button type="button" aria-pressed={caching} onClick={() => setCaching(!caching)}>
          Caching
        </button>
        <div className="ml-auto">{actions}</div>
      </div>
      {caching && <Caching rows={rows} />}
      {byOrigin && <Origins rows={rows} firstParty={firstParty} />}
      {/* A small window scrolls the whole view instead of squeezing the list away. */}
      <div className={`min-h-[240px] flex-1 ${caching ? "hidden" : ""}`}>
        <Split
          label="Size of the list"
          stacked={narrow}
          share={share}
          onShare={setShare}
          first={
            <div ref={scroller} className="h-full overflow-auto">
              <table
                className={`table-fixed whitespace-nowrap [&_td]:py-0! ${compact ? "compact" : "min-w-[860px]"}`}
                aria-label="Network requests"
                aria-rowcount={rows.length + 1}
              >
                <colgroup>
                  {keyed(WIDTHS, (w) => w).map(({ key, item }) => (
                    <col key={key} style={{ width: compact && item === WIDTHS[0] ? "auto" : item }} />
                  ))}
                </colgroup>
                <thead className="sticky top-0 z-10 bg-(--base)">
                  <tr>
                    {header("url", "URL")}
                    {header("status", "Status")}
                    {header("type", "Type")}
                    {header("transfer", "Transfer")}
                    {header("decoded", "Decoded")}
                    {header("time", "Time")}
                    {header("start", "Start")}
                    <th>Waterfall (0 to {ms(total)})</th>
                  </tr>
                </thead>
                <tbody onKeyDown={onKey}>
                  {above > 0 && <tr style={{ height: above }} />}
                  {items.map((item) => {
                    const r = rows[item.index] as NetworkRequest;
                    const bad = r.state === "failed" || (r.status ?? 0) >= 400;
                    const chosen = r.id === selectedId;
                    return (
                      <tr
                        key={r.id}
                        aria-selected={chosen}
                        className={bad ? "text-(--danger)" : ""}
                        style={{ height: ROW }}
                      >
                        <td className="truncate">
                          <button
                            type="button"
                            className="link mono block! w-full truncate"
                            title={r.url}
                            onClick={() => choose(r)}
                          >
                            {host(r.url) === firstParty ? r.url.slice(new URL(r.url).origin.length) : r.url}
                          </button>
                        </td>
                        <td>
                          <span className="flex items-center gap-1">
                            {bad && <Icon name="warning" size={13} />}
                            {r.status ?? r.state}
                          </span>
                        </td>
                        <td className="truncate">
                          <span
                            aria-hidden="true"
                            className="mr-2 inline-block size-2 rounded-[2px]"
                            style={{ background: `var(--${tokenOf(r.type)})` }}
                          />
                          {r.type}
                        </td>
                        <td>
                          <Bar value={r.cache ? 0 : (r.encodedBytes ?? 0)} max={heaviest} className="w-7">
                            {r.cache ?? bytes(r.encodedBytes)}
                          </Bar>
                        </td>
                        <td className="mono">{bytes(r.decodedBytes)}</td>
                        <td>
                          <Bar
                            value={r.endMs === null ? 0 : r.endMs - r.startMs}
                            max={slowest}
                            token="scripting"
                            className="w-7"
                          >
                            {r.endMs === null ? "unfinished" : ms(r.endMs - r.startMs)}
                          </Bar>
                        </td>
                        <td className="mono">{ms(r.startMs)}</td>
                        <td>
                          <Waterfall request={r} total={total} />
                        </td>
                      </tr>
                    );
                  })}
                  {below > 0 && <tr style={{ height: below }} />}
                </tbody>
              </table>
            </div>
          }
          second={selected && <div className="h-full bg-(--surface)">{details(selected)}</div>}
        />
      </div>
    </div>
  );
}

function Recorded({ requests, sessionId }: { requests: readonly NetworkRequest[]; sessionId: string }) {
  const { selection, select, report } = useStore();
  return (
    <Table
      requests={requests}
      selectedId={selection.requestId}
      onSelect={(row, total) => select({ requestId: row.id, range: [row.startMs, row.endMs ?? total] })}
      actions={
        <button
          type="button"
          onClick={() => call("network.export", { sessionId }).then((f) => saveText(f.fileName, f.json), report)}
        >
          Export sanitized JSON
        </button>
      }
      details={(request) => (
        <RequestDetail request={request} live={false} onClose={() => select({ requestId: null, range: null })} />
      )}
    />
  );
}

function Live({ version }: { version: number }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data, error, reload } = useVersioned("traffic", version, () => call("traffic.list", {}));
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data?.length)
    return data ? (
      <Empty icon="network" title="No requests">
        Nothing was loaded since the list was cleared. Reload the page to see everything it loads.
      </Empty>
    ) : (
      <Loading />
    );
  return (
    <Table
      requests={data}
      selectedId={selectedId}
      onSelect={(row) => setSelectedId(row.id)}
      actions={
        <button type="button" onClick={() => void attempt(call("traffic.clear", {}).then(reload))}>
          Clear
        </button>
      }
      details={(request) => <RequestDetail request={request} live onClose={() => setSelectedId(null)} />}
    />
  );
}

/** One view for both origins of requests. The choice appears only while there is something to choose. */
export function Network() {
  const debug = useDebug((s) => s.state);
  const [live, setLive] = useState(true);
  return (
    <Panel
      view="network"
      actions={
        <>
          {debug && (
            <select
              aria-label="Requests from"
              value={live ? "debug" : "session"}
              onChange={(e) => setLive(e.target.value === "debug")}
            >
              <option value="debug">Debug browser (live)</option>
              <option value="session">Selected session</option>
            </select>
          )}
          <FixWithAi view="network" live={debug !== null && live} />
        </>
      }
    >
      {debug && live ? (
        <Live version={debug.trafficVersion} />
      ) : (
        <SessionData empty="" load={(sessionId) => call("network.list", { sessionId })}>
          {(requests, sessionId) =>
            requests.length ? (
              <Recorded key={sessionId} requests={requests} sessionId={sessionId} />
            ) : (
              <Empty>No requests were recorded in this session.</Empty>
            )
          }
        </SessionData>
      )}
    </Panel>
  );
}
