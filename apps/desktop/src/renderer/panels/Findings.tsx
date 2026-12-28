import type { Finding } from "@pulse/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { useStore } from "../store.ts";
import { Empty, keyed, ms, Panel, SessionData } from "../ui.tsx";

const EDGE = { critical: "border-l-(--danger)", warning: "border-l-(--warning)", info: "border-l-(--muted)" };
const TONE = { critical: "text-(--danger)", warning: "text-(--warning)", info: "text-(--muted)" };

function List({ findings }: { findings: Finding[] }) {
  const select = useStore((s) => s.select);
  const [severity, setSeverity] = useState("");
  const shown = findings.filter((f) => !severity || f.severity === severity);
  return (
    <div className="p-3">
      <select aria-label="Filter by severity" value={severity} onChange={(e) => setSeverity(e.target.value)}>
        <option value="">All severities ({findings.length})</option>
        <option value="critical">Critical</option>
        <option value="warning">Warning</option>
        <option value="info">Info</option>
      </select>
      <ul className="m-0 list-none p-0">
        {shown.map((f) => (
          <li
            key={f.ruleId}
            className={`mt-2 border border-l-2 border-(--line) bg-(--surface) p-3 ${EDGE[f.severity]}`}
          >
            <h3 className="m-0 text-[13px]">
              <span className={TONE[f.severity]}>{f.severity}:</span> {f.title}
            </h3>
            <p className="my-1 whitespace-pre-wrap break-all">{f.detail}</p>
            <p className="my-1 text-(--muted)">
              {f.basis === "measured" ? "Measured in this session" : "Audit model estimate"} · confidence {f.confidence}{" "}
              · rule {f.ruleId} v{f.ruleVersion}
            </p>
            <p className="my-1">
              <strong>Fix:</strong> {f.fix}
            </p>
            <p className="my-1">
              <strong>Retest:</strong> {f.verify}
            </p>
            <details>
              <summary>Evidence ({f.evidence.length})</summary>
              <ul>
                {keyed(f.evidence, (e) => `${e.source}:${e.ref}`).map(({ key, item: e }) => (
                  <li key={key} className="mono">
                    {e.source}: {e.ref}{" "}
                    {e.startMs !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          select({
                            range: [e.startMs as number, (e.startMs as number) + 50],
                            requestId: e.source === "network" ? e.ref : null,
                          })
                        }
                      >
                        at {ms(e.startMs)}, select
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Findings() {
  return (
    <Panel title="Findings">
      <SessionData empty="" load={(sessionId) => call("findings.list", { sessionId })}>
        {(findings, sessionId) =>
          findings.length ? (
            <List key={sessionId} findings={findings} />
          ) : (
            <Empty>No rule fired for this session. That does not prove the page has no problems.</Empty>
          )
        }
      </SessionData>
    </Panel>
  );
}
