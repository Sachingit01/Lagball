// The frame around every debug view: open the browser, steer it, and close it. The controls exist only here.
import {
  DEFAULT_DEBUG,
  DEVICES,
  type DebugConditions,
  type DebugState,
  type DeviceId,
  NETWORKS,
  VISION,
} from "@lagball/contracts";
import { type ReactNode, useContext, useState } from "react";
import { call } from "../api.ts";
import { attempt, startDebug, type Tool, useDebug } from "../debug.ts";
import { Icon, type IconName } from "../icons.tsx";
import { useActiveSession, useStore } from "../store.ts";
import { Embedded, Field, Note, Panel } from "../ui.tsx";
import { Choices } from "../viz.tsx";
import { openPanel } from "../workspace.tsx";

const FLAGS = {
  "Page behavior": [
    ["cacheDisabled", "Bypass the HTTP cache"],
    ["scriptDisabled", "Turn JavaScript off (after a reload)"],
    ["reducedMotion", "Prefer reduced motion"],
    ["print", "Print styles"],
  ],
  "Draw over the page": [
    ["paintRects", "Painted areas"],
    ["layoutShifts", "Layout shifts"],
    ["layerBorders", "Layer borders"],
    ["scrollBottlenecks", "Scroll handlers that can delay scrolling"],
    ["fpsMeter", "Frame rate meter"],
  ],
} as const;

const options = (table: Record<string, string | { label: string }>) =>
  Object.entries(table).map(([id, value]) => (
    <option key={id} value={id}>
      {typeof value === "string" ? value : value.label}
    </option>
  ));

function Conditions({ value, onChange }: { value: DebugConditions; onChange: (next: DebugConditions) => void }) {
  const set = (change: Partial<DebugConditions>) => onChange({ ...value, ...change });
  const pick = <K extends "device" | "network" | "vision" | "colorScheme">(
    key: K,
    label: string,
    table: Record<DebugConditions[K], string | { label: string }>,
    also: Partial<DebugConditions> = {},
  ) => (
    <Field label={label}>
      <select value={value[key]} onChange={(e) => set({ ...also, [key]: e.target.value })}>
        {options(table)}
      </select>
    </Field>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
        {pick("device", "Device", DEVICES, { size: null })}
        {pick("network", "Network", NETWORKS)}
        <Field label="CPU slowdown">
          <select value={value.cpuSlowdown} onChange={(e) => set({ cpuSlowdown: Number(e.target.value) })}>
            {[1, 2, 4, 6, 20].map((rate) => (
              <option key={rate} value={rate}>
                {rate === 1 ? "None" : `${rate}x slower`}
              </option>
            ))}
          </select>
        </Field>
        {pick("colorScheme", "Color scheme", { "": "As the system", light: "Light", dark: "Dark" })}
        {pick("vision", "Vision", VISION)}
      </div>
      <div className="flex flex-wrap gap-x-10 gap-y-3">
        {Object.entries(FLAGS).map(([title, flags]) => (
          <fieldset key={title} className="m-0 border-0 p-0">
            <legend className="mb-1 p-0 font-semibold">{title}</legend>
            {flags.map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 py-0.5">
                <input type="checkbox" checked={value[key]} onChange={(e) => set({ [key]: e.target.checked })} />
                {label}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
    </div>
  );
}

/** Opens the page. Shown wherever the open page would be. */
export function Launch() {
  const { path, environmentId, environments } = useStore();
  const active = useActiveSession();
  const draft = useDebug((s) => s.draft);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof draft>) => useDebug.setState({ draft: { ...draft, ...change } });
  const base = environments.find((e) => e.id === environmentId)?.baseUrl.replace(/\/$/, "");
  const blocked = !environmentId
    ? "Add an environment in Projects first."
    : active
      ? `Wait until the ${active.kind} has finished.`
      : "";
  return (
    <form
      className="mx-auto flex max-w-[680px] flex-col gap-5 px-5 py-10"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        void attempt(startDebug()).finally(() => setBusy(false));
      }}
    >
      <div>
        <h3 className="title m-0 text-[22px]">Open the page and look inside it</h3>
        {base && (
          <p className="mono m-0 mt-1.5 break-all">
            {base}
            {path}
          </p>
        )}
        <p className="m-0 mt-1.5 max-w-[62ch] text-(--muted)">
          Click and type in the page as usual, with its elements, console, requests, code and storage beside it. This is
          for inspecting, not for measuring: nothing you see is stored, and recordings and audits wait until it is
          closed.
        </p>
      </div>
      <Choices
        label="Where to show it"
        value={draft.headless ? "inside" : "window"}
        options={[
          {
            id: "inside",
            title: "Inside Lagball",
            text: "Beside the inspection tools (a headless Chrome)",
            icon: "browser",
          },
          {
            id: "window",
            title: "In a Chrome window",
            text: "Also mirrored here. Use it to sign in with a password manager",
            icon: "desktop",
          },
        ]}
        onChange={(where) => set({ headless: where === "inside" })}
      />
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={draft.persistProfile}
          onChange={(e) => set({ persistProfile: e.target.checked })}
        />
        Keep logins in the project profile
      </label>
      <details>
        <summary className="font-semibold">Conditions and overlays</summary>
        <div className="card mt-3 p-4">
          <Conditions value={draft.conditions} onChange={(conditions) => set({ conditions })} />
        </div>
      </details>
      <div className="flex items-center gap-3">
        <button type="submit" className="primary min-h-10! px-5!" disabled={busy || blocked !== ""}>
          <Icon name="browser" />
          {busy ? "Opening…" : "Open debug browser"}
        </button>
        {blocked && <span className="text-(--muted)">{blocked}</span>}
      </div>
    </form>
  );
}

const Tip = ({
  icon,
  label,
  run,
  ...rest
}: { icon: IconName; label: string; run: () => void } & React.AriaAttributes & { disabled?: boolean }) => (
  <button type="button" className="quiet px-2!" aria-label={label} title={label} onClick={run} {...rest}>
    <Icon name={icon} />
  </button>
);

const DEVICE_ICONS = Object.keys(DEVICES) as DeviceId[];

function change(state: DebugState, next: DebugConditions): void {
  // Shown at once. The engine confirms it with its next state.
  useDebug.setState({ state: { ...state, conditions: next } });
  void attempt(call("debug.conditions", next));
}

/** The size that the page is laid out for. */
function Viewport({ state, scale }: { state: DebugState; scale: number }) {
  const { conditions } = state;
  const size = conditions.size ?? DEVICES[conditions.device];
  const resize = (next: { width: number; height: number }) =>
    change(state, { ...conditions, size: { width: Math.round(next.width), height: Math.round(next.height) } });
  const side = (name: "width" | "height") => (
    <input
      // Another size from the engine replaces the field; the same size leaves what is being typed.
      key={size[name]}
      type="number"
      aria-label={`Page ${name}`}
      title={`Page ${name} in CSS pixels`}
      className="mono min-h-7! w-[68px] px-1.5! text-center"
      min={240}
      max={4000}
      defaultValue={size[name]}
      onBlur={(e) =>
        e.target.validity.valid &&
        e.target.valueAsNumber !== size[name] &&
        resize({ width: size.width, height: size.height, [name]: e.target.valueAsNumber })
      }
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, not for a toolbar
    <div role="group" aria-label="Viewport" className="flex items-center gap-1.5">
      <div className="segmented">
        {DEVICE_ICONS.map((id) => (
          <button
            key={id}
            type="button"
            className="px-2!"
            aria-label={DEVICES[id].label}
            title={DEVICES[id].label}
            aria-pressed={conditions.device === id && conditions.size === null}
            onClick={() => change(state, { ...conditions, device: id, size: null })}
          >
            <Icon name={id} />
          </button>
        ))}
      </div>
      {side("width")}
      <span aria-hidden="true" className="text-(--muted)">
        x
      </span>
      {side("height")}
      <Tip icon="rotate" label="Rotate" run={() => resize({ width: size.height, height: size.width })} />
      <span className="mono text-(--muted)" title="Size of the page in this view">
        {Math.round(scale * 100)}%
      </span>
    </div>
  );
}

/** Navigation of the open page. The browser workspace adds the size of the page and its own actions. */
export function BrowserBar({ state, scale, actions }: { state: DebugState; scale?: number; actions?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const go = (to: "back" | "forward" | "reload" | "reload-without-cache") => attempt(call("debug.navigate", { to }));
  const changed = Object.entries(state.conditions).filter(
    ([key, value]) => value !== DEFAULT_DEBUG[key as keyof DebugConditions],
  ).length;
  return (
    <div className="border-b border-(--line) bg-(--surface)">
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, not for browser controls */}
      <div className="flex flex-wrap items-center gap-1 px-2 py-1.5" role="group" aria-label="Debug browser">
        <Tip icon="back" label="Back" run={() => void go("back")} />
        <Tip icon="forward" label="Forward" run={() => void go("forward")} />
        <Tip icon="reload" label="Reload" run={() => void go("reload")} />
        <form
          className="min-w-[150px] flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            const text = (typed ?? state.url).trim();
            const url = /^https?:\/\//i.test(text) ? text : `https://${text}`;
            setTyped(null);
            void attempt(call("debug.open", { url }));
          }}
        >
          <input
            aria-label="Address of the open page"
            className="mono w-full rounded-full! px-3.5!"
            spellCheck={false}
            value={typed ?? state.url}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => setTyped(null)}
            onKeyDown={(e) => e.key === "Escape" && setTyped(null)}
          />
        </form>
        {scale !== undefined && <Viewport state={state} scale={scale} />}
        <button
          type="button"
          className="px-2.5!"
          aria-label="Conditions"
          title={`Network, CPU, vision and overlays${changed ? `, ${changed} changed` : ""}`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon name="settings" />
          {changed > 0 && changed}
        </button>
        {actions}
        <button
          type="button"
          title="Ends this browser. Nothing is kept"
          onClick={() => void attempt(call("debug.stop", {}))}
        >
          Close browser
        </button>
      </div>
      {open && (
        <div className="border-t border-(--line) p-4">
          <Conditions value={state.conditions} onChange={(next) => change(state, next)} />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" title="Ignores the HTTP cache once" onClick={() => void go("reload-without-cache")}>
              Reload without cache
            </button>
            {scale === undefined && state.headless && (
              <Note>What Chrome draws over the page is seen in the Browser view.</Note>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function DebugPanel({ view, children }: { view: Tool; children: (state: DebugState) => ReactNode }) {
  const state = useDebug((s) => s.state);
  const embedded = useContext(Embedded);
  return (
    <Panel
      view={view}
      actions={
        state &&
        !embedded && (
          <button
            type="button"
            onClick={() => {
              useDebug.setState({ tool: view });
              openPanel("browser");
            }}
          >
            <Icon name="browser" />
            Show beside the page
          </button>
        )
      }
    >
      {state ? (
        <div className="flex h-full flex-col">
          {!embedded && <BrowserBar state={state} />}
          <div className="min-h-0 flex-1">{children(state)}</div>
        </div>
      ) : (
        <Launch />
      )}
    </Panel>
  );
}
