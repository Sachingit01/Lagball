// The document tree, the styles of an element, and changes to both.
import type { CodePlace, DomNode, NodeDetails, StyleDeclaration, StyleRange } from "@lagball/contracts";
import { LagballError } from "@lagball/contracts";
import type { Wire } from "./protocol.ts";
import { markOverridden, type RawRule, ruleText } from "./styles.ts";

const MAX_CHILDREN = 1000;
const MAX_RESULTS = 100;
const MAX_HTML = 5_000_000;

type Described = Awaited<ReturnType<typeof describeNode>>;
type RawNode = Pick<
  Described,
  | "backendNodeId"
  | "nodeType"
  | "nodeName"
  | "localName"
  | "nodeValue"
  | "attributes"
  | "childNodeCount"
  | "shadowRootType"
> & {
  children?: RawNode[];
  shadowRoots?: RawNode[];
  contentDocument?: RawNode;
};
type MatchedStyles = Awaited<ReturnType<typeof matchedStyles>>;
type CssRule = NonNullable<MatchedStyles["matchedCSSRules"]>[number]["rule"];
type CssStyle = CssRule["style"];

const describeNode = async ({ send }: Wire, backendNodeId: number) =>
  (await send("DOM.describeNode", { backendNodeId, depth: 2, pierce: true })).node;
const matchedStyles = ({ send }: Wire, nodeId: number) => send("CSS.getMatchedStylesForNode", { nodeId });

const KINDS: Record<number, DomNode["kind"]> = {
  1: "element",
  3: "text",
  8: "comment",
  9: "document",
  10: "doctype",
};

const inside = (node: RawNode): RawNode[] => [
  ...(node.contentDocument ? [node.contentDocument] : []),
  ...(node.shadowRoots ?? []),
  ...(node.children ?? []),
];
/** Whitespace between tags is noise in a tree. */
const isBlank = (node: RawNode) => node.nodeType === 3 && node.nodeValue.trim() === "";

function toNode(node: RawNode): DomNode {
  const flat = node.attributes ?? [];
  const attributes: [string, string][] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) attributes.push([flat[i] ?? "", (flat[i + 1] ?? "").slice(0, 2000)]);
  const children = inside(node);
  const [only] = children;
  const onlyText =
    children.length === 1 && only?.nodeType === 3 && only.nodeValue.length <= 200 ? only.nodeValue : null;
  return {
    id: node.backendNodeId,
    kind: node.shadowRootType ? "shadow" : (KINDS[node.nodeType] ?? "other"),
    name: node.localName || node.nodeName,
    text: node.nodeValue.slice(0, 2000),
    attributes,
    // The browser may only give the number of children, or none for a frame of another process.
    hasChildren:
      onlyText === null && (children.some((c) => !isBlank(c)) || (!children.length && !!node.childNodeCount)),
    onlyText,
  };
}

const quadSize = (quad: readonly number[]) => {
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0, x3 = 0, y3 = 0] = quad;
  return { width: Math.hypot(x2 - x1, y2 - y1), height: Math.hypot(x3 - x2, y3 - y2) };
};

const HIGHLIGHT = {
  showInfo: true,
  showStyles: true,
  showAccessibilityInfo: true,
  contentColor: { r: 63, g: 214, b: 179, a: 0.35 },
  paddingColor: { r: 116, g: 205, b: 124, a: 0.4 },
  borderColor: { r: 239, g: 193, b: 79, a: 0.6 },
  marginColor: { r: 255, g: 178, b: 87, a: 0.45 },
};

const PARENTS = `function () {
  const out = [];
  let node = this;
  while (node) {
    node = node.parentNode || node.host || (node.defaultView && node.defaultView.frameElement) || null;
    if (node) out.push(node);
  }
  return out;
}`;

export function createDom(wire: Wire, events: { changed: () => void; placeOf: (scriptId: string) => string }) {
  const { send, on } = wire;
  const sheets = new Map<string, string>();
  let ready: Promise<number> | undefined;

  on("CSS.styleSheetAdded", ({ header }) => sheets.set(header.styleSheetId, header.sourceURL));
  on("CSS.styleSheetRemoved", ({ styleSheetId }) => sheets.delete(styleSheetId));
  on("DOM.documentUpdated", () => {
    ready = undefined;
    events.changed();
  });
  for (const event of [
    "DOM.childNodeInserted",
    "DOM.childNodeRemoved",
    "DOM.childNodeCountUpdated",
    "DOM.attributeModified",
    "DOM.attributeRemoved",
    "DOM.characterDataModified",
    "DOM.shadowRootPushed",
    "DOM.shadowRootPopped",
  ] as const) {
    on(event, events.changed);
  }

  /** Node ids of the protocol exist only after the document was requested, and end with it. */
  function root(): Promise<number> {
    if (!ready) {
      const request = send("DOM.getDocument", { depth: 0 }).then((r) => r.root.backendNodeId);
      ready = request;
      request.catch(() => {
        if (ready === request) ready = undefined;
      });
    }
    return ready;
  }

  async function nodeId(id: number): Promise<number> {
    await root();
    const { nodeIds } = await send("DOM.pushNodesByBackendIdsToFrontend", { backendNodeIds: [id] });
    if (!nodeIds[0]) throw new LagballError("not_found", "This element is no longer in the page");
    return nodeIds[0];
  }

  async function objectOf(id: number): Promise<string> {
    const { object } = await send("DOM.resolveNode", { backendNodeId: id, objectGroup: "lagball-dom" });
    if (!object.objectId) throw new LagballError("not_found", "This element is no longer in the page");
    return object.objectId;
  }

  const release = () => send("Runtime.releaseObjectGroup", { objectGroup: "lagball-dom" });

  /** Ids from the document down to the node itself. */
  async function pathTo(id: number): Promise<number[]> {
    const { result } = await send("Runtime.callFunctionOn", {
      objectId: await objectOf(id),
      functionDeclaration: PARENTS,
      objectGroup: "lagball-dom",
    });
    const { result: items } = await send("Runtime.getProperties", {
      objectId: result.objectId ?? "",
      ownProperties: true,
    });
    const parents = items.filter((p) => /^\d+$/.test(p.name)).flatMap((p) => p.value?.objectId ?? []);
    const nodes = await Promise.all(parents.map((objectId) => send("DOM.describeNode", { objectId })));
    await release();
    return [...nodes.map((n) => n.node.backendNodeId).reverse(), id];
  }

  function rulesOf(styles: MatchedStyles): RawRule[] {
    const raw = (
      style: CssStyle,
      selector: string,
      source: string,
      inheritedFrom: string | null,
      context: string[],
      editable: boolean,
    ): RawRule => ({
      selector,
      context,
      source,
      inheritedFrom,
      range:
        editable && style.styleSheetId && style.range ? { styleSheetId: style.styleSheetId, ...style.range } : null,
      properties: style.cssProperties,
    });
    const fromRule = (rule: CssRule, inheritedFrom: string | null) => {
      const builtIn = rule.origin === "user-agent";
      const url = sheets.get(rule.styleSheetId ?? "") || "inline style sheet";
      const context = [
        ...(rule.media ?? []).map((m) => `@media ${m.text}`),
        ...(rule.containerQueries ?? []).map((c) => `@container ${c.text}`),
        ...(rule.supports ?? []).map((s) => `@supports ${s.text}`),
        ...(rule.layers ?? []).map((l) => `@layer ${l.text}`),
      ];
      const source = builtIn ? "built into the browser" : `${url}:${(rule.style.range?.startLine ?? 0) + 1}`;
      return raw(rule.style, rule.selectorList.text, source, inheritedFrom, context, !builtIn);
    };
    const own = (styles.matchedCSSRules ?? []).toReversed().map((m) => fromRule(m.rule, null));
    const inherited = (styles.inherited ?? []).flatMap((entry, i) => {
      const from = i === 0 ? "the parent" : `ancestor ${i + 1}`;
      return [
        ...(entry.inlineStyle?.cssProperties.length
          ? [raw(entry.inlineStyle, "style attribute", "element", from, [], true)]
          : []),
        ...entry.matchedCSSRules.toReversed().map((m) => fromRule(m.rule, from)),
      ];
    });
    return [
      ...(styles.inlineStyle ? [raw(styles.inlineStyle, "style attribute", "element", null, [], true)] : []),
      ...own,
      ...(styles.attributesStyle?.cssProperties.length
        ? [raw(styles.attributesStyle, "HTML attributes", "element", null, [], false)]
        : []),
      ...inherited,
    ];
  }

  async function listenersOf(id: number): Promise<NodeDetails["listeners"]> {
    const { listeners } = await send("DOMDebugger.getEventListeners", { objectId: await objectOf(id) });
    await release();
    return listeners.map((l) => {
      const place: CodePlace = { url: events.placeOf(l.scriptId), line: l.lineNumber, column: l.columnNumber };
      return { type: l.type, place: place.url ? place : null, passive: l.passive };
    });
  }

  async function accessibilityOf(id: number): Promise<NodeDetails["accessibility"]> {
    const { nodes } = await send("Accessibility.getPartialAXTree", { backendNodeId: id, fetchRelatives: false });
    const [found] = nodes;
    return found
      ? { role: String(found.role?.value ?? ""), name: String(found.name?.value ?? ""), ignored: found.ignored }
      : null;
  }

  return {
    pathTo,
    async children(id: number | null): Promise<{ node: DomNode; children: DomNode[]; left: number }> {
      const node = await describeNode(wire, id ?? (await root()));
      // Makes the browser report later changes below this node.
      if (node.nodeType !== 3 && node.nodeType !== 8) {
        const known = await nodeId(node.backendNodeId);
        await send("DOM.requestChildNodes", { nodeId: known, depth: 1 });
      }
      const all = inside(node).filter((child) => !isBlank(child));
      return {
        node: toNode(node),
        children: all.slice(0, MAX_CHILDREN).map(toNode),
        left: Math.max(0, all.length - MAX_CHILDREN),
      };
    },
    async search(query: string): Promise<number[][]> {
      await root();
      const { searchId, resultCount } = await send("DOM.performSearch", { query, includeUserAgentShadowDOM: false });
      if (!resultCount) return [];
      const { nodeIds } = await send("DOM.getSearchResults", {
        searchId,
        fromIndex: 0,
        toIndex: Math.min(resultCount, MAX_RESULTS),
      });
      await send("DOM.discardSearchResults", { searchId });
      const found = await Promise.all(nodeIds.map((n) => send("DOM.describeNode", { nodeId: n })));
      const paths: number[][] = [];
      for (const { node } of found) paths.push(await pathTo(node.backendNodeId));
      return paths;
    },
    async details(id: number): Promise<NodeDetails> {
      const raw = await describeNode(wire, id);
      const node = toNode(raw);
      if (node.kind !== "element") {
        return { node, box: null, rules: [], computed: [], listeners: [], accessibility: null };
      }
      const known = await nodeId(id);
      // Makes the element available as $0 in the console.
      await send("DOM.setInspectedNode", { nodeId: known });
      const [styles, { computedStyle }, accessibility] = await Promise.all([
        matchedStyles(wire, known),
        send("CSS.getComputedStyleForNode", { nodeId: known }),
        accessibilityOf(id),
      ]);
      const listeners = await listenersOf(id);
      const computed = computedStyle.map((c): [string, string] => [c.name, c.value]);
      const value = new Map(computed);
      const sides = (name: (side: string) => string) =>
        ["top", "right", "bottom", "left"].map((side) => value.get(name(side)) ?? "").join(" ");
      // An element without a box, such as one with display: none, has no model.
      const model = await send("DOM.getBoxModel", { backendNodeId: id }).then(
        (r) => r.model,
        () => null,
      );
      const box = model && {
        ...quadSize(model.border),
        margin: sides((s) => `margin-${s}`),
        border: sides((s) => `border-${s}-width`),
        padding: sides((s) => `padding-${s}`),
      };
      return { node, box, rules: markOverridden(rulesOf(styles)), computed, listeners, accessibility };
    },
    async setRule({ styleSheetId, ...range }: StyleRange, declarations: readonly StyleDeclaration[]): Promise<void> {
      await send("CSS.setStyleTexts", { edits: [{ styleSheetId, range, text: ruleText(declarations) }] });
      events.changed();
    },
    async html(id: number): Promise<string> {
      const { outerHTML } = await send("DOM.getOuterHTML", { backendNodeId: id });
      if (outerHTML.length > MAX_HTML)
        throw new LagballError("unsupported", "This element is too large to edit as text");
      return outerHTML;
    },
    async setHtml(id: number, html: string): Promise<void> {
      await send("DOM.setOuterHTML", { nodeId: await nodeId(id), outerHTML: html });
      events.changed();
    },
    async highlight(id: number | null): Promise<void> {
      if (id === null) await send("Overlay.hideHighlight");
      else await send("Overlay.highlightNode", { backendNodeId: id, highlightConfig: HIGHLIGHT });
    },
    async pick(on: boolean): Promise<void> {
      await send("Overlay.setInspectMode", { mode: on ? "searchForNode" : "none", highlightConfig: HIGHLIGHT });
    },
  };
}
