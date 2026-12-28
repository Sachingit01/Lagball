import { type BrowserCapabilities, CaptureConfig, DEFAULT_CAPTURE, DEVICES, NETWORKS } from "@pulse/contracts";
import { type ReactNode, useEffect, useState } from "react";
import { call } from "../api.ts";
import { useStore } from "../store.ts";
import { ErrorText, Field, Panel, useLoad } from "../ui.tsx";

/** Settings that rarely change, shown on request with a count of those that differ from the default. */
const ADVANCED = [
  "cpuSlowdown",
  "cache",
  "serviceWorkers",
  "locale",
  "timezone",
  "persistProfile",
  "blockUrls",
] as const;

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="m-0 grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3 border-0 border-t border-(--line) p-0 pt-3">
    <legend className="float-left col-span-full mb-1 p-0 font-semibold">{title}</legend>
    {children}
  </fieldset>
);

export function Record() {
  const { capture, path, projectId, scenarioId, note, report } = useStore();
  const { data: scenarios } = useLoad(`scenarios ${projectId}`, async () =>
    projectId ? call("scenarios.list", { projectId }) : [],
  );
  const [browser, setBrowser] = useState<BrowserCapabilities | null>(null);
  const set = (change: Partial<CaptureConfig>) => useStore.setState({ capture: { ...capture, ...change } });
  useEffect(() => {
    call("browser.capabilities", {}).then(setBrowser, report);
  }, [report]);
  const invalid = CaptureConfig.safeParse(capture).error?.issues[0];
  const changed = ADVANCED.filter((key) => JSON.stringify(capture[key]) !== JSON.stringify(DEFAULT_CAPTURE[key]));

  const select = <K extends keyof CaptureConfig>(
    key: K,
    label: string,
    options: readonly (readonly [string, string])[],
  ) => (
    <Field label={label}>
      <select value={String(capture[key])} onChange={(e) => set({ [key]: e.target.value })}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
  const check = (key: "headless" | "screenshots" | "persistProfile" | "captureSource", label: string) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={capture[key]} onChange={(e) => set({ [key]: e.target.checked })} />
      {label}
    </label>
  );
  const entries = (table: Record<string, { label: string }>) =>
    Object.entries(table).map(([id, v]) => [id, v.label] as const);

  return (
    <Panel title="Recording setup">
      <form className="flex max-w-[760px] flex-col gap-5 p-4" onSubmit={(e) => e.preventDefault()}>
        <p className="m-0 text-(--muted)" role="status">
          {browser === null
            ? "Checking browser…"
            : browser.available
              ? `Browser: ${browser.product} ${browser.version}, sandboxed, separate profile.`
              : `Browser unavailable: ${browser.error}. Install Google Chrome stable.`}
        </p>
        <Group title="What to record">
          <Field label="Path (relative to the environment base URL)">
            <input value={path} onChange={(e) => useStore.setState({ path: e.target.value })} />
          </Field>
          {select("mode", "Capture mode", [
            ["lightweight", "Lightweight: vitals and network"],
            ["trace", "Trace: main thread timeline (adds overhead)"],
            ["cpu", "CPU profile: sampled stacks (adds overhead)"],
            ["rendering", "Rendering: trace with frame events (adds overhead)"],
            ["memory", "Memory: allocation sampling and heap snapshots (adds overhead)"],
            ["coverage", "Coverage: executed code and CSS rules (adds overhead)"],
          ])}
          <Field label="Journey">
            <select
              value={scenarioId ?? ""}
              onChange={(e) => useStore.setState({ scenarioId: e.target.value || null })}
            >
              <option value="">None: I interact myself</option>
              {scenarios?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.definition.name} (revision {s.revision})
                </option>
              ))}
            </select>
          </Field>
          {capture.mode === "coverage" && check("captureSource", "Keep source text with coverage")}
        </Group>
        <Group title="Conditions">
          {select("device", "Device", entries(DEVICES))}
          {select("network", "Network", entries(NETWORKS))}
          <Field label="Stop automatically after (seconds)">
            <input
              type="number"
              min={3}
              max={600}
              value={capture.maxDurationSec}
              onChange={(e) => set({ maxDurationSec: Number(e.target.value) })}
            />
          </Field>
          <div className="flex flex-col justify-end gap-1.5">
            {check("headless", "Headless (no browser window, no manual interaction)")}
            {check("screenshots", "Take screenshots (they can show private content)")}
          </div>
        </Group>
        <details className="border-t border-(--line) pt-3">
          <summary className="font-semibold">
            Advanced{" "}
            <span className="font-normal text-(--muted)">
              {changed.length ? `${changed.length} changed` : "CPU, cache, logins, locale, blocked requests"}
            </span>
          </summary>
          <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3">
            <Field label="CPU slowdown (1 to 20)">
              <input
                type="number"
                min={1}
                max={20}
                value={capture.cpuSlowdown}
                onChange={(e) => set({ cpuSlowdown: Number(e.target.value) })}
              />
            </Field>
            {select("cache", "Cache", [
              ["cold", "Cold: empty cache"],
              ["warm", "Warm: page loaded once first"],
            ])}
            {select("serviceWorkers", "Service workers", [
              ["allow", "Allow"],
              ["block", "Block"],
            ])}
            <Field label="Locale">
              <input value={capture.locale} onChange={(e) => set({ locale: e.target.value })} />
            </Field>
            <Field label="Time zone">
              <input value={capture.timezone} onChange={(e) => set({ timezone: e.target.value })} />
            </Field>
            <Field label="Block requests to these URLs (one pattern per line, * allowed)">
              <textarea
                rows={2}
                value={capture.blockUrls.join("\n")}
                onChange={(e) => set({ blockUrls: e.target.value ? e.target.value.split("\n") : [] })}
              />
            </Field>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            {check("persistProfile", "Keep logins in a project profile")}
            <button
              type="button"
              className="danger"
              disabled={!projectId}
              onClick={() => {
                if (
                  !projectId ||
                  !window.confirm("Delete the saved browser profile (cookies and logins) for this project?")
                )
                  return;
                call("profiles.clear", { projectId }).then(() => note("Saved browser profile deleted"), report);
              }}
            >
              Delete saved logins
            </button>
          </div>
          <p className="mb-0 max-w-[75ch] text-(--muted)">
            To record behind a login: enable the project profile, record with a visible window and sign in by hand. The
            profile is stored on this machine only and is never exported. Mobile devices are emulated and do not
            represent real hardware. Throttling applies to the page, not to its workers or cross-process frames.
          </p>
        </details>
        {invalid && (
          <ErrorText>
            {invalid.path.join(".")}: {invalid.message}
          </ErrorText>
        )}
      </form>
    </Panel>
  );
}
