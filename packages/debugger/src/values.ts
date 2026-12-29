// JavaScript values of the page as text, with a handle for looking inside.
import type { RemoteProperty, RemoteValue } from "@lagball/contracts";
import type { Wire } from "./protocol.ts";

const MAX_TEXT = 10_000;
const MAX_PROPERTIES = 500;

interface Preview {
  readonly description?: string;
  readonly overflow: boolean;
  readonly properties: readonly { name: string; type: string; subtype?: string; value?: string }[];
}
export interface RemoteObject {
  readonly type: string;
  readonly subtype?: string;
  readonly className?: string;
  readonly value?: unknown;
  readonly unserializableValue?: string;
  readonly description?: string;
  readonly objectId?: string;
  readonly preview?: Preview;
}

const cut = (text: string) =>
  text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}… (${text.length} characters)` : text;

function previewText(object: RemoteObject, { properties, overflow }: Preview): string {
  const list = object.subtype === "array" || object.subtype === "typedarray";
  const parts = properties.map((p) => {
    const value = p.type === "string" ? JSON.stringify(p.value ?? "") : (p.value ?? p.subtype ?? p.type);
    return list && /^\d+$/.test(p.name) ? value : `${p.name}: ${value}`;
  });
  if (overflow) parts.push("…");
  const [open, close] = list ? ["[", "]"] : ["{", "}"];
  const name = object.description === "Object" ? "" : `${object.description ?? object.className ?? ""} `;
  return `${name}${open}${parts.join(", ")}${close}`;
}

function textOf(object: RemoteObject): string {
  if (object.type === "undefined") return "undefined";
  if (object.type === "string") return String(object.value ?? "");
  if (object.subtype === "null") return "null";
  if (object.type === "function") return (object.description ?? "function").split("\n")[0] ?? "function";
  // The description of an error is its stack. Nodes and dates describe themselves well too.
  if (object.preview && !["error", "node", "date", "regexp"].includes(object.subtype ?? "")) {
    return previewText(object, object.preview);
  }
  return object.unserializableValue ?? object.description ?? String(object.value);
}

export const describe = (object: RemoteObject): RemoteValue => ({
  type: object.subtype ?? object.type,
  text: cut(textOf(object)),
  objectId: object.objectId ?? null,
});

/** console.log("%s is %d", …): the values are put into the text, and style directions are left out. */
export function formatLog(args: readonly RemoteObject[]): RemoteValue[] {
  const [first, ...rest] = args;
  if (first?.type !== "string" || !/%[sdifoOc]/.test(String(first.value))) return args.map(describe);
  const text = String(first.value).replace(/%([%sdifoOc])/g, (all, kind: string) => {
    if (kind === "%") return "%";
    const value = rest.shift();
    if (!value) return all;
    return kind === "c" ? "" : describe(value).text;
  });
  return [{ type: "string", text: cut(text), objectId: null }, ...rest.map(describe)];
}

export async function properties({ send }: Wire, objectId: string): Promise<RemoteProperty[]> {
  const { result, internalProperties = [] } = await send("Runtime.getProperties", {
    objectId,
    ownProperties: true,
    generatePreview: true,
  });
  const own = result.flatMap((p): RemoteProperty[] => {
    if (p.value) return [{ name: p.name, value: describe(p.value) }];
    // Reading an accessor runs code of the page, so it is only named.
    return p.get ? [{ name: p.name, value: { type: "accessor", text: "(getter, not called)", objectId: null } }] : [];
  });
  const internal = internalProperties.flatMap((p): RemoteProperty[] =>
    p.value ? [{ name: `[[${p.name.replace(/^\[\[|\]\]$/g, "")}]]`, value: describe(p.value) }] : [],
  );
  const shown = own.slice(0, MAX_PROPERTIES);
  if (own.length > shown.length) {
    const text = `${own.length - shown.length} more are not shown`;
    shown.push({ name: "…", value: { type: "note", text, objectId: null } });
  }
  return [...shown, ...internal];
}
