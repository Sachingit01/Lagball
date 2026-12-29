// The debug browser: one live page that the user inspects by hand. Nothing here is a measurement, and nothing is stored.
import { z } from "zod";
import { DEVICES, NETWORKS } from "./capture.ts";

const keys = <T extends object>(object: T) => Object.keys(object) as [keyof T & string, ...(keyof T & string)[]];

export const VISION = {
  none: "Normal vision",
  blurredVision: "Blurred vision",
  reducedContrast: "Reduced contrast",
  protanopia: "Protanopia (no red)",
  deuteranopia: "Deuteranopia (no green)",
  tritanopia: "Tritanopia (no blue)",
  achromatopsia: "Achromatopsia (no color)",
} as const;

export const Viewport = z.strictObject({
  width: z.number().int().min(240).max(4000),
  height: z.number().int().min(240).max(4000),
});
export type Viewport = z.infer<typeof Viewport>;

export const DebugConditions = z.strictObject({
  device: z.enum(keys(DEVICES)),
  /** Replaces the size of the device. */
  size: Viewport.nullable(),
  network: z.enum(keys(NETWORKS)),
  cpuSlowdown: z.number().min(1).max(20),
  cacheDisabled: z.boolean(),
  scriptDisabled: z.boolean(),
  colorScheme: z.enum(["", "light", "dark"]),
  reducedMotion: z.boolean(),
  print: z.boolean(),
  vision: z.enum(keys(VISION)),
  // Drawn by Chrome over the page.
  paintRects: z.boolean(),
  layoutShifts: z.boolean(),
  layerBorders: z.boolean(),
  scrollBottlenecks: z.boolean(),
  fpsMeter: z.boolean(),
});
export type DebugConditions = z.infer<typeof DebugConditions>;

export const DEFAULT_DEBUG: DebugConditions = {
  device: "desktop",
  size: null,
  network: "none",
  cpuSlowdown: 1,
  cacheDisabled: false,
  scriptDisabled: false,
  colorScheme: "",
  reducedMotion: false,
  print: false,
  vision: "none",
  paintRects: false,
  layoutShifts: false,
  layerBorders: false,
  scrollBottlenecks: false,
  fpsMeter: false,
};

/** One picture of the open page. The size is in CSS pixels, which is what the input below counts in. */
export const PageFrame = z.object({ jpegBase64: z.string(), width: z.number(), height: z.number() });
export type PageFrame = z.infer<typeof PageFrame>;

/** Bits as in the protocol: Alt 1, Ctrl 2, Meta 4, Shift 8. */
const Modifiers = z.number().int().min(0).max(15);
const Point = { x: z.number(), y: z.number(), modifiers: Modifiers };
export const PageInput = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("mouse"),
    action: z.enum(["move", "down", "up"]),
    ...Point,
    button: z.enum(["none", "left", "middle", "right"]),
    buttons: z.number().int().min(0).max(31),
    clicks: z.number().int().min(0).max(3),
  }),
  z.strictObject({ type: z.literal("wheel"), ...Point, deltaX: z.number(), deltaY: z.number() }),
  z.strictObject({
    type: z.literal("key"),
    action: z.enum(["down", "up"]),
    key: z.string().max(40),
    code: z.string().max(40),
    keyCode: z.number().int().min(0).max(255),
    /** What the key types. Empty for keys such as the arrows. */
    text: z.string().max(4),
    modifiers: Modifiers,
  }),
  /** Pasted text. */
  z.strictObject({ type: z.literal("text"), text: z.string().min(1).max(100_000) }),
]);
export type PageInput = z.infer<typeof PageInput>;

export const RemoteValue = z.object({
  type: z.string(),
  text: z.string(),
  /** Set when the value has properties to look at. Valid until the page navigates. */
  objectId: z.string().nullable(),
});
export type RemoteValue = z.infer<typeof RemoteValue>;
export const RemoteProperty = z.object({ name: z.string(), value: RemoteValue });
export type RemoteProperty = z.infer<typeof RemoteProperty>;

/** Lines and columns count from 0, as in the protocol. The interface adds 1. */
export const CodePlace = z.object({ url: z.string(), line: z.number(), column: z.number() });
export type CodePlace = z.infer<typeof CodePlace>;

export const DebugEntry = z.object({
  id: z.string(),
  at: z.number(),
  kind: z.enum(["log", "exception", "browser", "input", "result"]),
  level: z.enum(["debug", "info", "warning", "error"]),
  values: z.array(RemoteValue),
  place: CodePlace.nullable(),
});
export type DebugEntry = z.infer<typeof DebugEntry>;

export const Breakpoint = z.object({
  id: z.string(),
  url: z.string(),
  line: z.number(),
  /** Set when the breakpoint was placed in an original file of a source map. */
  original: z.object({ file: z.string(), line: z.number() }).nullable(),
  condition: z.string(),
  /** False until a script with this address has been loaded. */
  bound: z.boolean(),
});
export type Breakpoint = z.infer<typeof Breakpoint>;

export const CallFrame = z.object({
  id: z.string(),
  name: z.string(),
  scriptId: z.string(),
  place: CodePlace,
  original: z.object({ file: z.string(), line: z.number() }).nullable(),
  scopes: z.array(z.object({ type: z.string(), name: z.string(), value: RemoteValue })),
});
export type CallFrame = z.infer<typeof CallFrame>;

export const PauseMode = z.enum(["none", "uncaught", "all"]);
export type PauseMode = z.infer<typeof PauseMode>;

export const DebugState = z.object({
  url: z.string(),
  conditions: DebugConditions,
  headless: z.boolean(),
  paused: z.object({ reason: z.string(), detail: z.string(), frames: z.array(CallFrame) }).nullable(),
  pauseOn: PauseMode,
  breakpoints: z.array(Breakpoint),
  requests: z.number(),
  failedRequests: z.number(),
  picking: z.boolean(),
  /** The element chosen on the page last, with its ancestors from the document down. */
  picked: z.object({ turn: z.number(), path: z.array(z.number()) }).nullable(),
  // Counters that rise when the lists behind them changed.
  domVersion: z.number(),
  trafficVersion: z.number(),
  scriptsVersion: z.number(),
});
export type DebugState = z.infer<typeof DebugState>;

export const DomNode = z.object({
  /** Backend node id: stays valid as long as the node exists. */
  id: z.number(),
  kind: z.enum(["element", "text", "comment", "document", "doctype", "shadow", "other"]),
  name: z.string(),
  text: z.string(),
  attributes: z.array(z.tuple([z.string(), z.string()])),
  hasChildren: z.boolean(),
  /** The text of an element that contains nothing else. */
  onlyText: z.string().nullable(),
});
export type DomNode = z.infer<typeof DomNode>;

export const StyleDeclaration = z.object({
  name: z.string().trim().min(1).max(200),
  value: z.string().max(20_000),
  important: z.boolean(),
  enabled: z.boolean(),
});
export type StyleDeclaration = z.infer<typeof StyleDeclaration>;

export const StyleRange = z.strictObject({
  styleSheetId: z.string().max(200),
  startLine: z.number().int(),
  startColumn: z.number().int(),
  endLine: z.number().int(),
  endColumn: z.number().int(),
});
export type StyleRange = z.infer<typeof StyleRange>;

export const StyleRule = z.object({
  selector: z.string(),
  /** Conditions around the rule, such as media queries. */
  context: z.array(z.string()),
  source: z.string(),
  /** The ancestor that the rule applies to, when its values are inherited. */
  inheritedFrom: z.string().nullable(),
  /** Null for rules that cannot be changed, such as those built into the browser. */
  range: StyleRange.nullable(),
  declarations: z.array(StyleDeclaration.extend({ valid: z.boolean(), overridden: z.boolean() })),
});
export type StyleRule = z.infer<typeof StyleRule>;

export const NodeDetails = z.object({
  node: DomNode,
  box: z
    .object({
      width: z.number(),
      height: z.number(),
      margin: z.string(),
      border: z.string(),
      padding: z.string(),
    })
    .nullable(),
  /** Strongest rule first. */
  rules: z.array(StyleRule),
  computed: z.array(z.tuple([z.string(), z.string()])),
  listeners: z.array(z.object({ type: z.string(), place: CodePlace.nullable(), passive: z.boolean() })),
  accessibility: z.object({ role: z.string(), name: z.string(), ignored: z.boolean() }).nullable(),
});
export type NodeDetails = z.infer<typeof NodeDetails>;

export const DebugScript = z.object({
  id: z.string(),
  url: z.string(),
  /** First line inside its document. More than 0 for inline scripts. */
  startLine: z.number(),
  length: z.number(),
  hasMap: z.boolean(),
});
export type DebugScript = z.infer<typeof DebugScript>;

export const DebugStorage = z.object({
  origin: z.string(),
  usageBytes: z.number(),
  quotaBytes: z.number(),
  cookies: z.array(
    z.object({
      name: z.string(),
      value: z.string(),
      domain: z.string(),
      path: z.string(),
      /** Null for a cookie that ends with the browser session. */
      expires: z.number().nullable(),
      httpOnly: z.boolean(),
      secure: z.boolean(),
      sameSite: z.string(),
      bytes: z.number(),
    }),
  ),
  local: z.array(z.tuple([z.string(), z.string()])),
  session: z.array(z.tuple([z.string(), z.string()])),
  databases: z.array(
    z.object({
      name: z.string(),
      version: z.number(),
      stores: z.array(z.object({ name: z.string(), records: z.number() })),
    }),
  ),
  caches: z.array(z.object({ id: z.string(), name: z.string() })),
  workers: z.array(z.object({ scope: z.string(), script: z.string(), status: z.string(), running: z.string() })),
});
export type DebugStorage = z.infer<typeof DebugStorage>;

const Key = z.string().max(10_000);
export const StorageChange = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("set-item"),
    area: z.enum(["local", "session"]),
    key: Key,
    value: z.string().max(10_000_000),
  }),
  z.strictObject({ action: z.literal("remove-item"), area: z.enum(["local", "session"]), key: Key }),
  z.strictObject({ action: z.literal("delete-cookie"), name: Key, domain: Key, path: Key }),
  z.strictObject({ action: z.literal("clear-store"), database: Key, store: Key }),
  z.strictObject({ action: z.literal("delete-database"), database: Key }),
  z.strictObject({ action: z.literal("delete-cache"), cacheId: Key }),
  z.strictObject({ action: z.literal("update-worker"), scope: Key }),
  z.strictObject({ action: z.literal("activate-worker"), scope: Key }),
  z.strictObject({ action: z.literal("unregister-worker"), scope: Key }),
  /** Cookies and all storage of the page's origin. */
  z.strictObject({ action: z.literal("clear-all") }),
]);
export type StorageChange = z.infer<typeof StorageChange>;

export const RequestDetails = z.object({
  url: z.string(),
  requestHeaders: z.record(z.string(), z.string()),
  responseHeaders: z.record(z.string(), z.string()),
  postData: z.string().nullable(),
  body: z
    .object({ text: z.string(), base64: z.boolean(), mimeType: z.string(), bytes: z.number(), truncated: z.boolean() })
    .nullable(),
  bodyError: z.string().nullable(),
});
export type RequestDetails = z.infer<typeof RequestDetails>;
