import type { AuditSummary } from "@pulse/contracts";
import { useState } from "react";
import { call, saveText } from "../api.ts";
import { useActiveSession, useStore } from "../store.ts";
import { Panel, SessionData } from "../ui.tsx";

const score = (value: number | null) => (value === null ? "n/a" : String(Math.round(value * 100)));

function Report({ audit, sessionId }: { audit: AuditSummary; sessionId: string }) {
  const { report } = useStore();
  const [category, setCategory] = useState(audit.categories[0]?.id ?? "");
  const [passed, setPassed] = useState(false);
  const audits = audit.audits.filter(
    (a) =>
      a.category === category &&
      a.mode !== "manual" &&
      (passed || a.score === null ? passed || a.mode === "error" : a.score < 0.9),
  );
  const manual = audit.audits.filter((a) => a.category === category && a.mode === "manual");
  return (
    <div className="p-3">
      <p className="mt-0">
        Lighthouse {audit.lighthouseVersion} · {audit.formFactor} · {audit.throttlingMethod} throttling (scores and
        timings are {audit.throttlingMethod === "simulate" ? "model estimates" : "measured under applied throttling"}) ·{" "}
        <span className="mono">{audit.url}</span>
      </p>
      {audit.runtimeError && (
        <p role="alert" className="text-(--danger)">
          Lighthouse runtime error: {audit.runtimeError}
        </p>
      )}
      {audit.warnings.map((w) => (
        <p key={w} className="text-(--warning)">
          {w}
        </p>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {audit.categories.map((c) => (
          <button key={c.id} type="button" aria-pressed={c.id === category} onClick={() => setCategory(c.id)}>
            {c.title}: {score(c.score)}
          </button>
        ))}
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={passed} onChange={(e) => setPassed(e.target.checked)} /> Show all audits
        </label>
        <button
          type="button"
          className="ml-auto"
          onClick={() => call("audits.raw", { sessionId }).then((f) => saveText(f.fileName, f.json), report)}
        >
          Export raw report (unredacted)
        </button>
      </div>
      <table className="mt-2">
        <thead>
          <tr>
            <th>Score</th>
            <th>Audit</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          {audits.map((a) => (
            <tr key={a.id}>
              <td className="mono">
                {a.mode === "notApplicable"
                  ? "not applicable"
                  : a.mode === "error"
                    ? "error"
                    : a.mode === "informative"
                      ? "info"
                      : score(a.score)}
              </td>
              <td>
                <details>
                  <summary>{a.title}</summary>
                  <p className="text-(--muted)">{a.description}</p>
                </details>
              </td>
              <td className="mono">{a.displayValue}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {manual.length > 0 && (
        <details>
          <summary>Manual checks ({manual.length})</summary>
          <ul>
            {manual.map((a) => (
              <li key={a.id}>{a.title}</li>
            ))}
          </ul>
        </details>
      )}

      <h3 className="text-[13px]">Accessibility (axe-core)</h3>
      {audit.axeError && (
        <p role="alert" className="text-(--danger)">
          axe did not run: {audit.axeError}
        </p>
      )}
      {audit.axe && (
        <>
          <p>
            {audit.axe.violations.length} violated rule(s), {audit.axe.passes} passed, {audit.axe.incomplete} need
            review. axe {audit.axe.version}, page state after load.
          </p>
          <table>
            <thead>
              <tr>
                <th>Impact</th>
                <th>Rule</th>
                <th>Elements</th>
              </tr>
            </thead>
            <tbody>
              {audit.axe.violations.map((v) => (
                <tr key={v.id}>
                  <td>{v.impact}</td>
                  <td>
                    {v.help}
                    <div className="mono text-(--muted)">{v.helpUrl}</div>
                  </td>
                  <td className="mono">{v.nodes.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p className="text-(--muted)">
        Automated checks cannot establish WCAG conformance or search ranking. Also check keyboard navigation, screen
        reader output and visual context by hand.
      </p>
    </div>
  );
}

export function Audit() {
  const { projectId, environmentId, path, report, selectSession } = useStore();
  const active = useActiveSession();
  const [formFactor, setFormFactor] = useState<"mobile" | "desktop">("mobile");
  async function run() {
    if (!projectId || !environmentId) return;
    try {
      const session = await call("audits.run", { projectId, environmentId, path, formFactor });
      useStore.getState().upsertSession(session);
      selectSession(session.id);
    } catch (error) {
      report(error);
    }
  }
  return (
    <Panel
      title="Audit"
      actions={
        <>
          <select
            aria-label="Audit form factor"
            value={formFactor}
            onChange={(e) => setFormFactor(e.target.value as "mobile" | "desktop")}
          >
            <option value="mobile">Mobile</option>
            <option value="desktop">Desktop</option>
          </select>
          <button
            type="button"
            className="primary"
            disabled={!environmentId || active !== null}
            onClick={() => void run()}
          >
            Run audit
          </button>
          {active?.kind === "audit" && (
            <button type="button" onClick={() => call("sessions.cancel", { id: active.id }).catch(report)}>
              Cancel audit
            </button>
          )}
        </>
      }
    >
      <SessionData
        empty="Select an audit session, or run an audit. It uses a fresh browser without saved logins."
        load={(sessionId) => call("audits.get", { sessionId })}
      >
        {(audit, sessionId) => <Report key={sessionId} audit={audit} sessionId={sessionId} />}
      </SessionData>
    </Panel>
  );
}
