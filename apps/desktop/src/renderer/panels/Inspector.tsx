import { type Relation, relationsForRange, relationsForRequest } from "@pulse/analysis";
import { call } from "../api.ts";
import { useStore } from "../store.ts";
import { Empty, keyed, ms, Panel, SessionData } from "../ui.tsx";

function Relations({ relations }: { relations: Relation[] }) {
  const select = useStore((s) => s.select);
  if (!relations.length) return <Empty>No related evidence.</Empty>;
  return (
    <ul className="m-0 list-none px-3">
      {keyed(relations, (r) => `${r.from} ${r.to} ${r.type}`).map(({ key, item: r }) => (
        <li key={key} className="border-b border-(--line) py-1">
          <div className="mono break-all">
            {r.from} → {r.to}
          </div>
          <div className="text-(--muted)">
            {r.type} · {r.source} ·{" "}
            {r.confidence === "observed" ? "reported by the browser" : "same time, not proof of cause"}{" "}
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
    <Panel title="Evidence inspector">
      {!range && !requestId ? (
        <Empty>Select a request, a timeline event or a time range to see related evidence.</Empty>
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
                <p className="mono px-3">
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
