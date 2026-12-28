import type { NetworkRequest, Phases } from "@pulse/contracts";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState } from "react";
import { call, saveText } from "../api.ts";
import { useStore } from "../store.ts";
import { bytes, Canvas, Empty, keyed, ms, Panel, SessionData } from "../ui.tsx";

const PHASES: readonly (readonly [keyof Phases, string])[] = [
  ["queued", "line"],
  ["dns", "good"],
  ["connect", "warning"],
  ["tls", "rendering"],
  ["send", "muted"],
  ["wait", "scripting"],
  ["receive", "network"],
];
const ROW = 27;
const WIDTHS = ["28%", "60px", "80px", "80px", "80px", "90px", "80px", "auto"];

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
      height={ROW - 8}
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

function Details({ request }: { request: NetworkRequest }) {
  const headers = (title: string, values: Record<string, string>) => (
    <div>
      <h4 className="m-0">{title}</h4>
      {Object.keys(values).length === 0 && <div className="text-(--muted)">None of the recorded header names.</div>}
      {Object.entries(values).map(([k, v]) => (
        <div key={k} className="mono break-all">
          {k}: {v}
        </div>
      ))}
    </div>
  );
  return (
    <section className="grid grid-cols-4 gap-3 border-t border-(--line) p-3" aria-label="Selected request">
      <div>
        <h4 className="m-0">Request</h4>
        <div className="mono break-all">
          {request.method} {request.url}
        </div>
        <div>
          {request.status ?? "no status"} · {request.protocol ?? "n/a"} · priority {request.priority ?? "n/a"}
        </div>
        <div>
          State: {request.state}
          {request.errorText ? ` (${request.errorText})` : ""}
        </div>
        <div>
          Cache: {request.cache ?? "network"} · connection {request.connectionReused ? "reused" : "new or unknown"}
        </div>
        <div>
          Initiator: {request.initiator.type} {request.initiator.url}
        </div>
      </div>
      <div>
        <h4 className="m-0">Timing</h4>
        {PHASES.map(([phase, token]) => (
          <div key={phase} className="flex justify-between">
            <span>
              <span aria-hidden="true" style={{ color: `var(--${token})` }}>
                ■
              </span>{" "}
              {phase}
            </span>
            <span className="mono">
              {request.phases?.[phase] === null || !request.phases ? "unavailable" : ms(request.phases[phase])}
            </span>
          </div>
        ))}
      </div>
      {headers("Request headers (safe subset)", request.requestHeaders)}
      {headers("Response headers (safe subset)", request.responseHeaders)}
    </section>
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

function Table({ requests, sessionId }: { requests: NetworkRequest[]; sessionId: string }) {
  const { selection, select, report } = useStore();
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [byOrigin, setByOrigin] = useState(false);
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
  const selected = requests.find((r) => r.id === selection.requestId);
  useEffect(() => {
    const at = rows.findIndex((r) => r.id === selection.requestId);
    if (at >= 0) virtual.scrollToIndex(at);
  }, [selection.requestId, rows, virtual]);

  function choose(row: NetworkRequest | undefined) {
    if (row) select({ requestId: row.id, range: [row.startMs, row.endMs ?? total] });
  }
  function onKey(event: React.KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const at = rows.findIndex((r) => r.id === selection.requestId);
    choose(rows[Math.max(0, Math.min(rows.length - 1, at + (event.key === "ArrowDown" ? 1 : -1)))]);
  }

  const sum = (pick: (r: NetworkRequest) => number | null) => rows.reduce((n, r) => n + (pick(r) ?? 0), 0);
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
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 px-3 py-1">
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
        <span className="mono">
          {rows.length} of {requests.length} · {bytes(sum((r) => r.encodedBytes))} transferred ·{" "}
          {bytes(sum((r) => r.decodedBytes))} decoded · {rows.filter((r) => host(r.url) !== firstParty).length} third
          party
        </span>
        <button type="button" aria-pressed={byOrigin} onClick={() => setByOrigin(!byOrigin)}>
          Group by origin
        </button>
        <button
          type="button"
          className="ml-auto"
          onClick={() => call("network.export", { sessionId }).then((f) => saveText(f.fileName, f.json), report)}
        >
          Export sanitized JSON
        </button>
      </div>
      {byOrigin && <Origins rows={rows} firstParty={firstParty} />}
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto">
        <table className="table-fixed whitespace-nowrap" aria-label="Network requests" aria-rowcount={rows.length + 1}>
          <colgroup>
            {keyed(WIDTHS, (w) => w).map(({ key, item }) => (
              <col key={key} style={{ width: item }} />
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
              const chosen = r.id === selection.requestId;
              return (
                <tr
                  key={r.id}
                  aria-selected={chosen}
                  className={`${chosen ? "bg-(--surface)" : ""} ${bad ? "text-(--danger)" : ""}`}
                  style={{ height: ROW }}
                >
                  <td className="truncate">
                    <button
                      type="button"
                      className="mono block! w-full truncate border-0 bg-transparent p-0 text-left"
                      title={r.url}
                      onClick={() => choose(r)}
                    >
                      {r.url}
                    </button>
                  </td>
                  <td>{r.status ?? r.state}</td>
                  <td className="truncate">{r.type}</td>
                  <td className="mono">{r.cache ?? bytes(r.encodedBytes)}</td>
                  <td className="mono">{bytes(r.decodedBytes)}</td>
                  <td className="mono">{r.endMs === null ? "unfinished" : ms(r.endMs - r.startMs)}</td>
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
      {selected && <Details request={selected} />}
    </div>
  );
}

export function Network() {
  return (
    <Panel title="Network">
      <SessionData empty="" load={(sessionId) => call("network.list", { sessionId })}>
        {(requests, sessionId) =>
          requests.length ? (
            <Table key={sessionId} requests={requests} sessionId={sessionId} />
          ) : (
            <Empty>No requests were recorded in this session.</Empty>
          )
        }
      </SessionData>
    </Panel>
  );
}
