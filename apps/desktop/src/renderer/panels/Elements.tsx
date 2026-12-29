// The document tree beside the styles of the selected element. Changes act on the open page only.
import type { DomNode, NodeDetails, StyleDeclaration, StyleRule } from "@lagball/contracts";
import { type KeyboardEvent, type ReactNode, useContext, useEffect, useEffectEvent, useRef, useState } from "react";
import { call } from "../api.ts";
import { attempt, revealElement, showSource, useDebug, useVersioned } from "../debug.ts";
import { Icon } from "../icons.tsx";
import { Split } from "../split.tsx";
import { useStore } from "../store.ts";
import { DataTable, Embedded, Empty, ErrorText, keyed, Loading, Note, useLoad, useNarrow } from "../ui.tsx";
import { openPanel } from "../workspace.tsx";
import { DebugPanel } from "./DebugPanel.tsx";

interface TreeRow {
  readonly node: DomNode;
  readonly depth: number;
  readonly open: boolean;
  /** Children beyond the limit of one request. */
  readonly left: number;
}

const isOpen = (node: DomNode, toggled: ReadonlyMap<number, boolean>) =>
  toggled.get(node.id) ?? (node.kind === "document" || (node.kind === "element" && /^(html|body)$/.test(node.name)));

async function readTree(toggled: ReadonlyMap<number, boolean>): Promise<TreeRow[]> {
  async function visit(node: DomNode, depth: number): Promise<TreeRow[]> {
    const open = node.hasChildren && isOpen(node, toggled);
    if (!open) return [{ node, depth, open, left: 0 }];
    // A node that vanished since its parent was read has nothing to show. The next change reads the tree again.
    const { children, left } = await call("dom.children", { id: node.id }).catch(() => ({ children: [], left: 0 }));
    const inside = await Promise.all(children.map((child) => visit(child, depth + 1)));
    return [{ node, depth, open, left }, ...inside.flat()];
  }
  const { node } = await call("dom.children", { id: null });
  return visit(node, 0);
}

const LABELS: Partial<Record<DomNode["kind"], string>> = { document: "#document", shadow: "#shadow-root" };

function Label({ node }: { node: DomNode }) {
  if (node.kind === "text") return <span>"{node.text.trim()}"</span>;
  if (node.kind === "comment") return <span className="text-(--muted)">{`<!--${node.text}-->`}</span>;
  if (node.kind === "doctype") return <span className="text-(--muted)">{`<!doctype ${node.name}>`}</span>;
  if (node.kind !== "element") return <span className="text-(--muted)">{LABELS[node.kind] ?? node.name}</span>;
  return (
    <>
      <span className="text-(--rendering)">{`<${node.name}`}</span>
      {node.attributes.map(([name, value]) => (
        <span key={name}>
          {" "}
          <span className="text-(--scripting)">{name}</span>
          {value !== "" && <span className="text-(--good)">{`="${value.slice(0, 120)}"`}</span>}
        </span>
      ))}
      <span className="text-(--rendering)">{">"}</span>
      {node.onlyText !== null && (
        <>
          {node.onlyText.trim()}
          <span className="text-(--rendering)">{`</${node.name}>`}</span>
        </>
      )}
      {node.hasChildren && <span className="text-(--muted)">…</span>}
    </>
  );
}

const highlight = (id: number | null) => {
  // Drawing over the page is a convenience: a node that is gone needs no message.
  call("dom.highlight", { id }).catch(() => {});
};

function Tree({ rows }: { rows: readonly TreeRow[] }) {
  const { element, toggled } = useDebug();
  const list = useRef<HTMLDivElement>(null);
  const toggle = (id: number, open: boolean) => useDebug.setState({ toggled: new Map(toggled).set(id, open) });
  const choose = (row: TreeRow | undefined) => row && useDebug.setState({ element: row.node.id });
  const at = rows.findIndex((r) => r.node.id === element);
  const present = at >= 0;
  useEffect(() => {
    if (element === null || !present) return;
    const item = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    item?.scrollIntoView({ block: "nearest" });
    if (list.current?.contains(document.activeElement)) item?.focus({ preventScroll: true });
  }, [element, present]);

  function onKey(event: KeyboardEvent) {
    const row = rows[at];
    const parent = rows.slice(0, Math.max(0, at)).findLast((r) => r.depth < (row?.depth ?? 0));
    const actions: Record<string, () => void> = {
      ArrowDown: () => choose(rows[at + 1]),
      ArrowUp: () => choose(rows[Math.max(0, at - 1)]),
      ArrowRight: () => (row?.node.hasChildren && !row.open ? toggle(row.node.id, true) : choose(rows[at + 1])),
      ArrowLeft: () => (row?.open ? toggle(row.node.id, false) : choose(parent)),
      Home: () => choose(rows[0]),
      End: () => choose(rows.at(-1)),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }
  return (
    <div
      ref={list}
      role="tree"
      aria-label="Document"
      className="mono py-1"
      onKeyDown={onKey}
      onMouseLeave={() => highlight(null)}
    >
      {rows.map((row, i) => (
        // biome-ignore lint/a11y/useKeyWithClickEvents: the tree handles the keyboard for all its items
        <div
          key={row.node.id}
          role="treeitem"
          aria-level={row.depth + 1}
          aria-selected={i === at}
          {...(row.node.hasChildren ? { "aria-expanded": row.open } : {})}
          tabIndex={i === Math.max(0, at) ? 0 : -1}
          className={`cursor-default truncate pr-2 leading-[21px] ${i === at ? "bg-(--accent)/13" : "hover:bg-(--text)/5"}`}
          style={{ paddingLeft: 8 + row.depth * 14 }}
          onClick={() => choose(row)}
          onDoubleClick={() => row.node.hasChildren && toggle(row.node.id, !row.open)}
          onMouseEnter={() => row.node.kind === "element" && highlight(row.node.id)}
        >
          <span
            aria-hidden="true"
            className="inline-block w-4 cursor-pointer text-(--muted)"
            onClick={(e) => {
              e.stopPropagation();
              if (row.node.hasChildren) toggle(row.node.id, !row.open);
            }}
          >
            {row.node.hasChildren ? (row.open ? "▾" : "▸") : ""}
          </span>
          <Label node={row.node} />
          {row.left > 0 && <span className="text-(--warning)"> {row.left} more children are not shown</span>}
        </div>
      ))}
    </div>
  );
}

function Search() {
  const { report, note } = useStore();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; paths: readonly (readonly number[])[]; at: number } | null>(null);
  async function search() {
    const again = found?.query === query && found.paths.length > 0;
    const paths = again ? found.paths : await call("dom.search", { query });
    const at = again ? (found.at + 1) % paths.length : 0;
    setFound({ query, paths, at });
    const path = paths[at];
    if (path) revealElement(path);
    else note(`Nothing in the page matches ${query}`);
  }
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (query.trim()) search().catch(report);
      }}
    >
      <input
        type="search"
        aria-label="Find an element"
        placeholder="Text, CSS selector or XPath"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <button type="submit" disabled={!query.trim()}>
        {found?.query === query && found.paths.length > 1 ? "Next" : "Find"}
      </button>
      {found?.query === query && (
        <span role="status" className="text-(--muted)">
          {found.paths.length ? `${found.at + 1} of ${found.paths.length}` : "none"}
        </span>
      )}
    </form>
  );
}

type Edit = (declarations: readonly StyleDeclaration[]) => readonly StyleDeclaration[];

function Declaration({
  declaration: d,
  editable,
  onEdit,
}: {
  declaration: StyleRule["declarations"][number];
  editable: boolean;
  onEdit: (change: Partial<StyleDeclaration> | null) => void;
}) {
  const written = `${d.value}${d.important ? " !important" : ""}`;
  const commit = (text: string) => {
    const value = text.trim();
    if (value === written) return;
    onEdit(value ? { value: value.replace(/\s*!important$/i, ""), important: /!important$/i.test(value) } : null);
  };
  const lost = d.overridden || !d.enabled || !d.valid;
  const why = !d.valid ? "Chrome does not accept this value" : d.overridden ? "A stronger rule replaces this" : "";
  return (
    <li className="flex items-center gap-2 px-3 py-px" title={why}>
      <input
        type="checkbox"
        aria-label={`Use ${d.name}`}
        checked={d.enabled}
        disabled={!editable}
        onChange={(e) => onEdit({ enabled: e.target.checked })}
      />
      <span className={`mono shrink-0 text-(--scripting) ${lost ? "line-through" : ""}`}>{d.name}:</span>
      {editable ? (
        <input
          // A new value from the page replaces the field; the same value leaves what is being typed.
          key={written}
          aria-label={`Value of ${d.name}`}
          className="mono min-h-0! flex-1 py-0!"
          defaultValue={written}
          spellCheck={false}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit(e.currentTarget.value);
            if (e.key === "Escape") e.currentTarget.value = written;
          }}
        />
      ) : (
        <span className={`mono break-all ${lost ? "line-through" : ""}`}>{written}</span>
      )}
      {why && <span className="sr-only">{why}</span>}
    </li>
  );
}

function Rule({ rule, onEdit }: { rule: StyleRule; onEdit: (edit: Edit) => void }) {
  const [added, setAdded] = useState("");
  const editable = rule.range !== null;
  const plain = (list: readonly StyleDeclaration[]) =>
    list.map(({ name, value, important, enabled }) => ({ name, value, important, enabled }));
  return (
    <section aria-label={`Rule ${rule.selector}`} className="border-b border-(--line) py-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-3">
        <span className="mono line-clamp-2 font-semibold break-words" title={rule.selector}>
          {rule.selector}
        </span>
        <span className="max-w-full truncate text-(--muted)" title={rule.source}>
          {rule.source.split("/").at(-1)}
        </span>
      </div>
      {(rule.context.length > 0 || rule.inheritedFrom) && (
        <div className="px-3 text-(--muted)">
          {[...rule.context, ...(rule.inheritedFrom ? [`inherited from ${rule.inheritedFrom}`] : [])].join(", ")}
        </div>
      )}
      <ul className="m-0 list-none p-0">
        {keyed(rule.declarations, (d) => d.name).map(({ key, item }, i) => (
          <Declaration
            key={key}
            declaration={item}
            editable={editable}
            onEdit={(change) =>
              onEdit((list) =>
                plain(list).flatMap((d, n) => (n !== i ? [d] : change === null ? [] : [{ ...d, ...change }])),
              )
            }
          />
        ))}
      </ul>
      {editable && (
        <form
          className="px-3 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            const colon = added.indexOf(":");
            const value = added
              .slice(colon + 1)
              .replace(/;\s*$/, "")
              .trim();
            if (colon < 1 || !value) return;
            const important = /!important$/i.test(value);
            const own = {
              name: added.slice(0, colon).trim(),
              value: value.replace(/\s*!important$/i, ""),
              important,
              enabled: true,
            };
            onEdit((list) => [...plain(list), own]);
            setAdded("");
          }}
        >
          <input
            aria-label={`Add a declaration to ${rule.selector}`}
            className="mono min-h-0! w-full py-0!"
            placeholder="Add, for example color: red"
            value={added}
            onChange={(e) => setAdded(e.target.value)}
          />
        </form>
      )}
    </section>
  );
}

function Html({ id }: { id: number }) {
  const { data, error } = useLoad(`html ${id}`, () => call("dom.html", { id }));
  const [draft, setDraft] = useState<string | null>(null);
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return <Note>Loading…</Note>;
  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <textarea
        aria-label="HTML of the element"
        className="mono min-h-[200px] flex-1"
        spellCheck={false}
        value={draft ?? data.html}
        onChange={(e) => setDraft(e.target.value)}
      />
      <div>
        <button
          type="button"
          disabled={draft === null}
          onClick={() =>
            void attempt(
              call("dom.setHtml", { id, html: draft ?? "" }).then(() => useDebug.setState({ element: null })),
            )
          }
        >
          Replace the element
        </button>
      </div>
    </div>
  );
}

function Computed({ computed }: { computed: NodeDetails["computed"] }) {
  const [filter, setFilter] = useState("");
  return (
    <>
      <div className="px-3 py-2">
        <input
          type="search"
          aria-label="Filter computed styles"
          placeholder="Filter properties"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <DataTable
        label="Computed styles"
        heads={["Property", "Value"]}
        empty="No property matches."
        rows={computed
          .filter(([name]) => name.includes(filter.toLowerCase()))
          .map(([name, value]) => ({
            key: name,
            cells: [
              name,
              <span key="v" className="mono break-all">
                {value}
              </span>,
            ],
          }))}
      />
    </>
  );
}

function Listeners({ listeners }: { listeners: NodeDetails["listeners"] }) {
  return (
    <DataTable
      label="Event listeners"
      heads={["Event", "Handler", "Passive"]}
      empty="This element has no listeners of its own. A listener on an ancestor can still handle its events."
      rows={keyed(listeners, (l) => `${l.type}${l.place?.url}${l.place?.line}`).map(({ key, item: l }) => {
        const { place } = l;
        return {
          key,
          cells: [
            l.type,
            place ? (
              <button key="p" type="button" className="mono" onClick={() => showSource(place)}>
                {place.url.split("/").at(-1)}:{place.line + 1}
              </button>
            ) : (
              "unknown"
            ),
            l.passive ? "yes" : "no",
          ],
        };
      })}
    />
  );
}

/** The layers around the content, from the outside in. */
function BoxModel({ box }: { box: NonNullable<NodeDetails["box"]> }) {
  const layer = (name: string, value: string, token: string, inside: ReactNode) => (
    <div
      className="rounded-md px-2 pt-0.5 pb-1.5 text-center"
      style={{ background: `color-mix(in oklab, var(--${token}) 17%, var(--base))` }}
    >
      <div className="flex justify-between gap-3">
        <span className="text-(--muted)">{name}</span>
        <span className="mono">{value}</span>
      </div>
      {inside}
    </div>
  );
  const size = `${Math.round(box.width)} x ${Math.round(box.height)}`;
  return (
    <div className="my-1.5 max-w-[340px] text-[12px]">
      {layer(
        "margin",
        box.margin,
        "warning",
        layer(
          "border",
          box.border,
          "scripting",
          layer("padding", box.padding, "good", <div className="mono rounded-sm bg-(--network)/25 py-0.5">{size}</div>),
        ),
      )}
    </div>
  );
}

const TABS = ["Styles", "Computed", "Listeners", "HTML"] as const;

function Details({ id, version }: { id: number; version: number }) {
  const report = useStore((s) => s.report);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Styles");
  const [state, setState] = useState<{ details: NodeDetails | null; error: string }>({ details: null, error: "" });
  const latest = useRef<NodeDetails | null>(null);
  // Every edit moves the positions of the text after it, so edits run one by one on freshly read rules.
  const queue = useRef<Promise<void>>(Promise.resolve());

  const read = async () => {
    const details = await call("dom.details", { id });
    latest.current = details;
    setState({ details, error: "" });
  };
  const refresh = useEffectEvent(() => {
    queue.current = queue.current.then(read).catch((error: Error) => setState({ details: null, error: error.message }));
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new version means that the page changed
  useEffect(() => refresh(), [version]);

  function edit(index: number, change: Edit) {
    queue.current = queue.current
      .then(async () => {
        const rule = latest.current?.rules[index];
        if (!rule?.range) return;
        await call("dom.setRule", { range: rule.range, declarations: [...change(rule.declarations)] });
        await read();
      })
      .catch(report);
  }

  if (state.error) return <ErrorText>{state.error}</ErrorText>;
  const { details } = state;
  if (!details) return <Note>Loading…</Note>;
  const { node, box, accessibility } = details;
  if (node.kind !== "element") return <Empty>Only elements have styles. This is a {node.kind} node.</Empty>;
  const content = {
    Styles: keyed(details.rules, (r) => `${r.selector}${r.source}${r.context.join()}${r.inheritedFrom}`).map(
      ({ key, item }, i) => <Rule key={key} rule={item} onEdit={(change) => edit(i, change)} />,
    ),
    Computed: <Computed computed={details.computed} />,
    Listeners: <Listeners listeners={details.listeners} />,
    HTML: <Html id={id} />,
  }[tab];
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-(--line) px-3 py-1.5">
        <div className="mono truncate font-semibold">
          {`<${node.name}>`}{" "}
          {box ? `${Math.round(box.width * 100) / 100} x ${Math.round(box.height * 100) / 100}` : "has no box"}
        </div>
        {box && <BoxModel box={box} />}
        {accessibility && (
          <div className="text-(--muted)">
            {accessibility.ignored
              ? "Hidden from assistive technology"
              : accessibility.role === "generic" && !accessibility.name
                ? "No role or name for assistive technology"
                : `Announced as ${accessibility.role}${accessibility.name ? ` "${accessibility.name}"` : " without a name"}`}
          </div>
        )}
      </div>
      <div className="border-b border-(--line) px-3 py-1.5">
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields */}
        <div className="segmented" role="group" aria-label="Element details">
          {TABS.map((name) => (
            <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">{content}</div>
    </div>
  );
}

function Body({ version, picking }: { version: number; picking: boolean }) {
  const embedded = useContext(Embedded);
  const [share, setShare] = useState(0.58);
  const { element, toggled } = useDebug();
  const { box, narrow } = useNarrow(620);
  const { data, error } = useVersioned("tree", `${version}|${[...toggled].join()}`, () => readTree(toggled));
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-(--line) px-3 py-1.5">
        {!embedded && (
          <button
            type="button"
            aria-pressed={picking}
            onClick={() => {
              openPanel("browser");
              useDebug.setState({ tool: "elements" });
              void attempt(call("dom.pick", { on: !picking }));
            }}
          >
            <Icon name="pick" />
            {picking ? "Click an element in the page" : "Choose in the page"}
          </button>
        )}
        <Search />
      </div>
      {error && <ErrorText>{error}</ErrorText>}
      <div ref={box} className="min-h-0 flex-1">
        <Split
          label="Size of the document"
          stacked={narrow}
          share={share}
          onShare={setShare}
          first={<div className="h-full overflow-auto">{data ? <Tree rows={data} /> : !error && <Loading />}</div>}
          second={
            element === null ? (
              <Empty icon="pick" title="Nothing selected">
                Select an element to see and change its styles.
              </Empty>
            ) : (
              <Details key={element} id={element} version={version} />
            )
          }
        />
      </div>
    </div>
  );
}

export function Elements() {
  return (
    <DebugPanel view="elements">
      {({ domVersion, picking }) => <Body version={domVersion} picking={picking} />}
    </DebugPanel>
  );
}
