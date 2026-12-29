// What the page stored in the debug browser. Values are shown as they are and never saved by Lagball.
import type { DebugStorage, StorageChange } from "@lagball/contracts";
import { type ReactNode, useState } from "react";
import { call } from "../api.ts";
import { useVersioned } from "../debug.ts";
import { useStore } from "../store.ts";
import { bytes, DataTable, ErrorText, Heading, Note, useLoad } from "../ui.tsx";
import { Segmented } from "../viz.tsx";
import { DebugPanel } from "./DebugPanel.tsx";
import { Remote } from "./RemoteValues.tsx";

type Change = (change: StorageChange, question?: string) => void;
const Mono = ({ children }: { children: ReactNode }) => <span className="mono break-all">{children}</span>;

function Items({ area, items, change }: { area: "local" | "session"; items: DebugStorage["local"]; change: Change }) {
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const save = (name: string, next: string, last: string) => {
    if (next !== last) change({ action: "set-item", area, key: name, value: next });
  };
  return (
    <>
      <DataTable
        label={`${area === "local" ? "Local" : "Session"} storage items`}
        heads={["Key", "Value", ""]}
        empty="Nothing is stored here."
        rows={items.map(([name, text]) => ({
          key: name,
          cells: [
            <Mono key="k">{name}</Mono>,
            <input
              key={text}
              aria-label={`Value of ${name}`}
              className="mono w-full"
              defaultValue={text}
              onBlur={(e) => save(name, e.target.value, text)}
              onKeyDown={(e) => {
                if (e.key === "Enter") save(name, e.currentTarget.value, text);
                if (e.key === "Escape") e.currentTarget.value = text;
              }}
            />,
            <button
              key="d"
              type="button"
              aria-label={`Delete ${name}`}
              onClick={() => change({ action: "remove-item", area, key: name })}
            >
              Delete
            </button>,
          ],
        }))}
      />
      <form
        className="flex flex-wrap gap-2 px-3 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          change({ action: "set-item", area, key, value });
          setKey("");
          setValue("");
        }}
      >
        <input aria-label="New key" placeholder="Key" value={key} onChange={(e) => setKey(e.target.value)} />
        <input aria-label="New value" placeholder="Value" value={value} onChange={(e) => setValue(e.target.value)} />
        <button type="submit" disabled={!key}>
          Add
        </button>
      </form>
    </>
  );
}

function Cookies({ cookies, change }: { cookies: DebugStorage["cookies"]; change: Change }) {
  return (
    <DataTable
      label="Cookies"
      heads={["Name", "Value", "Domain and path", "Expires", "Protection", "Size", ""]}
      empty="This page has no cookies."
      rows={cookies.map((c) => ({
        key: `${c.name} ${c.domain} ${c.path}`,
        cells: [
          <Mono key="n">{c.name}</Mono>,
          <Mono key="v">{c.value}</Mono>,
          `${c.domain}${c.path}`,
          c.expires === null ? "with the browser" : new Date(c.expires).toLocaleString(),
          [c.httpOnly && "HttpOnly", c.secure && "Secure", c.sameSite && `SameSite=${c.sameSite}`]
            .filter(Boolean)
            .join(", ") || "none",
          bytes(c.bytes),
          <button
            key="d"
            type="button"
            aria-label={`Delete cookie ${c.name}`}
            onClick={() => change({ action: "delete-cookie", name: c.name, domain: c.domain, path: c.path })}
          >
            Delete
          </button>,
        ],
      }))}
    />
  );
}

const PAGE = 100;
/** Buttons for lists that the browser hands out in pages. */
function Pages({ skip, more, setSkip }: { skip: number; more: boolean; setSkip: (skip: number) => void }) {
  return (
    <div className="flex items-center gap-2 px-3 py-1">
      <button type="button" disabled={skip === 0} onClick={() => setSkip(skip - PAGE)}>
        Previous
      </button>
      <button type="button" disabled={!more} onClick={() => setSkip(skip + PAGE)}>
        Next
      </button>
    </div>
  );
}

function Records({ database, store, turn }: { database: string; store: string; turn: number }) {
  const [skip, setSkip] = useState(0);
  const { data, error } = useLoad(`${database} ${store} ${skip} ${turn}`, () =>
    call("application.records", { database, store, skip }),
  );
  if (error) return <ErrorText>{error}</ErrorText>;
  return (
    <>
      <Heading>Records of {store}</Heading>
      <DataTable
        label={`Records of ${store}`}
        heads={["Key", "Value"]}
        empty={data ? "This store is empty." : "Loading…"}
        rows={(data?.records ?? []).map((r) => ({
          key: r.key.text,
          cells: [<Remote key="k" value={r.key} />, <Remote key="v" value={r.value} />],
        }))}
      />
      <Pages skip={skip} more={data?.more ?? false} setSkip={setSkip} />
    </>
  );
}

function Databases({
  databases,
  change,
  turn,
}: {
  databases: DebugStorage["databases"];
  change: Change;
  turn: number;
}) {
  const [open, setOpen] = useState<{ database: string; store: string } | null>(null);
  if (!databases.length) return <Note>This page has no IndexedDB database.</Note>;
  return (
    <>
      {databases.map((db) => (
        <section key={db.name} aria-label={`Database ${db.name}`}>
          <div className="flex items-center justify-between pr-3">
            <Heading>
              {db.name} (version {db.version})
            </Heading>
            <button
              type="button"
              className="danger"
              onClick={() =>
                change({ action: "delete-database", database: db.name }, `Delete the database "${db.name}"?`)
              }
            >
              Delete database
            </button>
          </div>
          <DataTable
            label={`Stores of ${db.name}`}
            heads={["Object store", "Records", ""]}
            empty="This database has no object stores."
            rows={db.stores.map((s) => ({
              key: s.name,
              selected: open?.database === db.name && open.store === s.name,
              cells: [
                <button key="o" type="button" onClick={() => setOpen({ database: db.name, store: s.name })}>
                  {s.name}
                </button>,
                s.records,
                <button
                  key="c"
                  type="button"
                  aria-label={`Clear ${s.name}`}
                  onClick={() =>
                    change(
                      { action: "clear-store", database: db.name, store: s.name },
                      `Delete all records of "${s.name}"?`,
                    )
                  }
                >
                  Clear
                </button>,
              ],
            }))}
          />
        </section>
      ))}
      {open && <Records key={`${open.database} ${open.store}`} {...open} turn={turn} />}
    </>
  );
}

function Cached({ cacheId, name, turn }: { cacheId: string; name: string; turn: number }) {
  const [skip, setSkip] = useState(0);
  const { data, error } = useLoad(`${cacheId} ${skip} ${turn}`, () => call("application.cached", { cacheId, skip }));
  if (error) return <ErrorText>{error}</ErrorText>;
  return (
    <>
      <Heading>
        {name}: {data?.total ?? 0} responses
      </Heading>
      <DataTable
        label={`Responses in ${name}`}
        heads={["Method", "URL", "Status"]}
        empty={data ? "This cache is empty." : "Loading…"}
        rows={(data?.entries ?? []).map((e) => ({
          key: `${e.method} ${e.url}`,
          cells: [e.method, <Mono key="u">{e.url}</Mono>, e.status],
        }))}
      />
      <Pages skip={skip} more={skip + PAGE < (data?.total ?? 0)} setSkip={setSkip} />
    </>
  );
}

function Caches({ caches, change, turn }: { caches: DebugStorage["caches"]; change: Change; turn: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const chosen = caches.find((c) => c.id === open);
  return (
    <>
      <DataTable
        label="Caches"
        heads={["Cache", ""]}
        empty="This page has no Cache Storage. The HTTP cache is a different store: see Caching in the Network view."
        rows={caches.map((c) => ({
          key: c.id,
          selected: c.id === open,
          cells: [
            <button key="o" type="button" onClick={() => setOpen(c.id)}>
              {c.name}
            </button>,
            <button
              key="d"
              type="button"
              aria-label={`Delete cache ${c.name}`}
              onClick={() => change({ action: "delete-cache", cacheId: c.id }, `Delete the cache "${c.name}"?`)}
            >
              Delete
            </button>,
          ],
        }))}
      />
      {chosen && <Cached key={chosen.id} cacheId={chosen.id} name={chosen.name} turn={turn} />}
    </>
  );
}

function Workers({ workers, change }: { workers: DebugStorage["workers"]; change: Change }) {
  return (
    <DataTable
      label="Service workers"
      heads={["Script", "Scope", "Status", "Process", ""]}
      empty="No service worker is registered for this origin."
      rows={workers.map((w) => ({
        key: `${w.scope} ${w.script} ${w.status}`,
        cells: [
          <Mono key="s">{w.script}</Mono>,
          <Mono key="c">{w.scope}</Mono>,
          w.status,
          w.running,
          <span key="a" className="flex gap-1">
            <button type="button" onClick={() => change({ action: "update-worker", scope: w.scope })}>
              Update
            </button>
            <button
              type="button"
              disabled={w.status !== "installed"}
              title="Lets a waiting version take over"
              onClick={() => change({ action: "activate-worker", scope: w.scope })}
            >
              Activate
            </button>
            <button type="button" onClick={() => change({ action: "unregister-worker", scope: w.scope })}>
              Unregister
            </button>
          </span>,
        ],
      }))}
    />
  );
}

const AREAS = ["Cookies", "Local storage", "Session storage", "IndexedDB", "Cache storage", "Service workers"] as const;

function Body({ url }: { url: string }) {
  const { report } = useStore();
  const [area, setArea] = useState<(typeof AREAS)[number]>("Cookies");
  const [turn, setTurn] = useState(0);
  const refresh = () => setTurn((n) => n + 1);
  const { data, error } = useVersioned(`storage ${url}`, turn, () => call("application.get", {}));
  const change: Change = (input, question) => {
    if (question && !window.confirm(`${question} The page can lose data that it needs.`)) return;
    call("application.change", input).catch(report).finally(refresh);
  };
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return <Note>Loading…</Note>;
  const counts = {
    Cookies: data.cookies.length,
    "Local storage": data.local.length,
    "Session storage": data.session.length,
    IndexedDB: data.databases.length,
    "Cache storage": data.caches.length,
    "Service workers": data.workers.length,
  };
  const content = {
    Cookies: <Cookies cookies={data.cookies} change={change} />,
    "Local storage": <Items key="local" area="local" items={data.local} change={change} />,
    "Session storage": <Items key="session" area="session" items={data.session} change={change} />,
    IndexedDB: <Databases databases={data.databases} change={change} turn={turn} />,
    "Cache storage": <Caches caches={data.caches} change={change} turn={turn} />,
    "Service workers": <Workers workers={data.workers} change={change} />,
  }[area];
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-(--line) px-3 py-1.5">
        <Segmented
          label="Kind of storage"
          value={area}
          options={AREAS.map((name) => [name, `${name} (${counts[name]})`] as const)}
          onChange={setArea}
        />
        <span className="ml-auto text-(--muted)">
          {data.origin}: about {bytes(data.usageBytes)} used
        </span>
        <button type="button" onClick={refresh}>
          Refresh
        </button>
        <button
          type="button"
          className="danger"
          onClick={() => change({ action: "clear-all" }, `Delete cookies and all stored data of ${data.origin}?`)}
        >
          Clear site data
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">{content}</div>
    </div>
  );
}

export const Application = () => (
  <DebugPanel view="application">{({ url }) => <Body key={url} url={url} />}</DebugPanel>
);
