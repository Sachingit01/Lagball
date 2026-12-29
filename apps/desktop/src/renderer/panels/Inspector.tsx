import { type Relation, relationsForRange, relationsForRequest } from "@lagball/analysis";
import { call } from "../api.ts";
import { Icon } from "../icons.tsx";
import { useStore } from "../store.ts";
import { Empty, keyed, ms, Panel, SessionData } from "../ui.tsx";
import { Badge } from "../viz.tsx";

function Relations({ relations }: { relations: Relation[] }) {
  const select = useStore((s) => s.select);
  if (!relations.length) return <Empty>No related evidence.</Empty>;
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-3">
      {keyed(relations, (r) => `${r.from} ${r.to} ${r.type}`).map(({ key, item: r }) => (
        <li key={key} className="card p-3">
          <div className="mono break-all text-(--muted)">{r.from}</div>
          <div className="mono flex items-start gap-1.5 break-all">
            <span className="mt-0.5 text-(--accent)">
              <Icon name="arrow" size={13} />
            </span>
            {r.to}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-(--muted)">
            <Badge tone={r.confidence === "observed" ? "good" : "muted"}>
              {r.confidence === "observed" ? "reported by the browser" : "same time, not proof of cause"}
            </Badge>
            {r.type}, {r.source}
            {r.requestId && (
              <button type="button" onClick={() => select({ requestId: r.requestId ?? null })}>
                Show request
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Inspector() {
  const { range, requestId } = useStore((s) => s.selection);
  return (
    <Panel view="inspector">
      {!range && !requestId ? (
        <Empty icon="inspector" title="Nothing selected">
          Select a request, a timeline event or a time range to see related evidence.
        </Empty>
      ) : (
        <SessionData
          empty="No related evidence."
          deps={`${requestId}|${range?.join("-")}`}
          load={async (sessionId) => {
            const requests = await call("network.list", { sessionId });
            const request = requests.find((r) => r.id === requestId);
            if (request) return relationsForRequest(request, requests, await call("telemetry.get", { sessionId }));
            if (!range) return [];
            const bounds = { sessionId, fromMs: range[0], toMs: range[1] };
            const [trace, cpu] = await Promise.all([
              call("trace.query", { ...bounds, resolutionMs: 1 }),
              call("cpu.query", bounds),
            ]);
            return relationsForRange(range, requests, trace, cpu);
          }}
        >
          {(relations) => (
            <>
              {range && (
                <p className="mono mb-0 px-4">
                  Selection {ms(range[0])} to {ms(range[1])}
                </p>
              )}
              <Relations relations={relations} />
            </>
          )}
        </SessionData>
      )}
    </Panel>
  );
}
