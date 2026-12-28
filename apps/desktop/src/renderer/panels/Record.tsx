import { type BrowserCapabilities, CaptureConfig, DEVICES, NETWORKS } from "@pulse/contracts";
import { useEffect, useState } from "react";
import { call } from "../api.ts";
import { useStore } from "../store.ts";
import { ErrorText, Field, Panel, useLoad } from "../ui.tsx";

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
  const entries = (table: Record<string, { label: string }>) =>
    Object.entries(table).map(([id, v]) => [id, v.label] as const);

  return (
    <Panel title="Recording setup">
      <p className="m-0 p-3" role="status">
        {browser === null
          ? "Checking browser…"
          : browser.available
            ? `Browser: ${browser.product} ${browser.version}, sandboxed, separate profile.`
            : `Browser unavailable: ${browser.error}. Install Google Chrome stable.`}
      </p>
      <form className="grid max-w-[720px] grid-cols-2 gap-3 px-3 pb-3" onSubmit={(e) => e.preventDefault()}>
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
        {select("device", "Device", entries(DEVICES))}
        {select("network", "Network", entries(NETWORKS))}
        <Field label="CPU slowdown (1 to 20)">
          <input
            type="number"
            min={1}
            max={20}
            value={capture.cpuSlowdown}
            onChange={(e) => set({ cpuSlowdown: Number(e.target.value) })}
          />
        </Field>
        <Field label="Stop automatically after (seconds)">
          <input
            type="number"
            min={3}
            max={600}
            value={capture.maxDurationSec}
            onChange={(e) => set({ maxDurationSec: Number(e.target.value) })}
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
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={capture.headless} onChange={(e) => set({ headless: e.target.checked })} />
          Headless (no browser window, no manual interaction)
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={capture.persistProfile}
            onChange={(e) => set({ persistProfile: e.target.checked })}
          />
          Keep logins in a project profile
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={capture.screenshots}
            onChange={(e) => set({ screenshots: e.target.checked })}
          />
          Take screenshots (they can show private content)
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            disabled={capture.mode !== "coverage"}
            checked={capture.captureSource}
            onChange={(e) => set({ captureSource: e.target.checked })}
          />
          Keep source text with coverage
        </label>
        <Field label="Journey">
          <select value={scenarioId ?? ""} onChange={(e) => useStore.setState({ scenarioId: e.target.value || null })}>
            <option value="">None: I interact myself</option>
            {scenarios?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.definition.name} (revision {s.revision})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Block requests to these URLs (one pattern per line, * allowed)">
          <textarea
            rows={2}
            value={capture.blockUrls.join("\n")}
            onChange={(e) => set({ blockUrls: e.target.value ? e.target.value.split("\n") : [] })}
          />
        </Field>
      </form>
      {invalid && (
        <ErrorText>
          {invalid.path.join(".")}: {invalid.message}
        </ErrorText>
      )}
      <div className="flex items-center gap-3 px-3 pb-3">
        <button
          type="button"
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
      <p className="m-0 px-3 pb-3 text-(--muted)">
        To record behind a login: enable the project profile, record with a visible window and sign in by hand. The
        profile is stored on this machine only and is never exported. Mobile devices are emulated and do not represent
        real hardware. Throttling applies to the page, not to its workers or cross-process frames.
      </p>
    </Panel>
  );
}
