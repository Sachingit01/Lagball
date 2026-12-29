// The selected request, one question per tab: what was said (headers), what was sent, what came back, how long it took.
import type { NetworkRequest, Phases, RequestDetails } from "@lagball/contracts";
import { type ReactNode, useState } from "react";
import { inspectPage } from "../actions.ts";
import { call } from "../api.ts";
import { Icon } from "../icons.tsx";
import { bytes, Empty, ErrorText, keyed, Loading, ms, Note, useLoad } from "../ui.tsx";
import { Segmented } from "../viz.tsx";

export const PHASES: readonly (readonly [keyof Phases, string])[] = [
  ["queued", "edge"],
  ["dns", "good"],
  ["connect", "warning"],
  ["tls", "rendering"],
  ["send", "muted"],
  ["wait", "scripting"],
  ["receive", "network"],
];
const PHASE_NAMES: Record<keyof Phases, string> = {
  queued: "Queued",
  dns: "Finding the server",
  connect: "Connecting",
  tls: "Securing (TLS)",
  send: "Sending",
  wait: "Waiting for the server",
  receive: "Downloading",
};

type Tab = "headers" | "payload" | "response" | "timing";
const TABS = [
  ["headers", "Headers"],
  ["payload", "Payload"],
  ["response", "Response"],
  ["timing", "Timing"],
] as const;

type Pairs = readonly (readonly [string, ReactNode])[];

function Fields({ title, pairs, empty = "None." }: { title: string; pairs: Pairs; empty?: string }) {
  return (
    <details open>
      <summary className="font-semibold">
        {title} <span className="font-normal text-(--muted)">{pairs.length}</span>
      </summary>
      {pairs.length === 0 ? (
        <Note>{empty}</Note>
      ) : (
        <dl className="m-0 mt-1 grid grid-cols-[minmax(100px,30%)_1fr] gap-x-4 gap-y-1">
          {keyed(pairs, ([name]) => name).map(({ key, item: [name, value] }) => (
            <div key={key} className="contents">
              <dt className="break-words text-(--muted)">{name}</dt>
              <dd className="mono m-0 break-all">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </details>
  );
}

const Code = ({ label, text }: { label: string; text: string }) => (
  <section aria-label={label}>
    <pre className="mono m-0 overflow-x-auto rounded-[8px] border border-(--line) bg-(--base) p-3 whitespace-pre-wrap break-all">
      {text}
    </pre>
  </section>
);

/** Indented JSON, or null when the text is not JSON. */
function indented(text: string): string | null {
  if (!/^\s*[[{]/.test(text)) return null;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
}

/** Readable first, with the text as it was on demand. */
function Text({ label, text }: { label: string; text: string }) {
  const [raw, setRaw] = useState(false);
  const pretty = indented(text);
  return (
    <>
      {pretty !== null && (
        <Segmented
          label={`Format of the ${label.toLowerCase()}`}
          value={raw ? "raw" : "pretty"}
          options={[
            ["pretty", "Formatted"],
            ["raw", "As sent"],
          ]}
          onChange={(next) => setRaw(next === "raw")}
        />
      )}
      <Code label={label} text={raw ? text : (pretty ?? text)} />
    </>
  );
}

function Headers({ request, full }: { request: NetworkRequest; full: RequestDetails | null }) {
  const { initiator } = request;
  const general: Pairs = [
    ["URL", request.url],
    ["Method", request.method],
    ["Status", request.status ?? "no status"],
    ["State", request.errorText ? `${request.state} (${request.errorText})` : request.state],
    ["Protocol", request.protocol ?? "not reported"],
    ["Priority", request.priority ?? "not reported"],
    ["Type", request.mimeType ? `${request.type}, ${request.mimeType}` : request.type],
    ["Served from", request.cache ?? "network"],
    ["Connection", request.connectionReused ? "reused" : "new or unknown"],
    ["Started by", [initiator.type, initiator.url, initiator.line].filter((v) => v !== null).join(" ")],
  ];
  const headers = (values: Record<string, string>) => Object.entries(values);
  const empty = full ? "None." : "None of the recorded header names.";
  return (
    <>
      <Fields title="General" pairs={general} />
      <Fields
        title="Response headers"
        pairs={headers(full?.responseHeaders ?? request.responseHeaders)}
        empty={empty}
      />
      <Fields title="Request headers" pairs={headers(full?.requestHeaders ?? request.requestHeaders)} empty={empty} />
      {!full && <Note>A recording keeps only headers that carry no personal data.</Note>}
    </>
  );
}

function Payload({ request, full }: { request: NetworkRequest; full: RequestDetails | null }) {
  const url = full?.url ?? request.url;
  const query = URL.canParse(url) && !url.startsWith("data:") ? [...new URL(url).searchParams] : [];
  const sent = full?.postData ?? null;
  const type = Object.entries(full?.requestHeaders ?? {}).find(([name]) => name.toLowerCase() === "content-type")?.[1];
  const form = sent !== null && type?.startsWith("application/x-www-form-urlencoded");
  return (
    <>
      {query.length > 0 && <Fields title="Query parameters" pairs={query} />}
      {form && <Fields title="Form data" pairs={[...new URLSearchParams(sent)]} />}
      {sent !== null && !form && <Text label="Sent data" text={sent} />}
      {sent === null && query.length === 0 && (
        <Note>{full ? "This request sent no query parameters and no data." : "No query parameters."}</Note>
      )}
      {!full && request.method !== "GET" && <Note>Sent data is not stored with a recording.</Note>}
    </>
  );
}

function Response({ full }: { full: RequestDetails }) {
  const { body, bodyError } = full;
  if (bodyError) return <Note>The browser no longer has the content: {bodyError}</Note>;
  if (!body?.bytes) return <Note>This response has no content.</Note>;
  const size = `${body.mimeType || "unknown type"}, ${bytes(body.bytes)}${body.truncated ? ", only the start is shown" : ""}`;
  return (
    <>
      <Note>{size}</Note>
      {!body.base64 && <Text label="Response" text={body.text} />}
      {body.base64 && body.mimeType.startsWith("image/") && !body.truncated ? (
        <img
          alt="Response"
          className="max-h-80 max-w-full self-start rounded-[8px] border border-(--line)"
          src={`data:${body.mimeType};base64,${body.text}`}
        />
      ) : (
        body.base64 && <Note>The response is binary and is not shown as text.</Note>
      )}
    </>
  );
}

function Timing({ request }: { request: NetworkRequest }) {
  const { phases, startMs, endMs } = request;
  const took = endMs === null ? null : endMs - startMs;
  const measured = PHASES.map(([phase, token]) => ({ phase, token, duration: phases?.[phase] ?? null }));
  const scale = Math.max(1, took ?? measured.reduce((sum, p) => sum + (p.duration ?? 0), 0));
  let at = 0;
  return (
    <>
      <div className="flex flex-wrap gap-x-7 gap-y-2">
        {(
          [
            ["Started", ms(startMs)],
            ["Ended", endMs === null ? "unfinished" : ms(endMs)],
            ["Total", took === null ? "unfinished" : ms(took)],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <div className="figure text-[17px]">{value}</div>
            <div className="text-[12px] text-(--muted)">{label}</div>
          </div>
        ))}
      </div>
      {!phases && <Note>The browser did not report the phases of this request.</Note>}
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Phases">
        {measured.map(({ phase, token, duration }) => {
          const from = at;
          at += duration ?? 0;
          return (
            <li key={phase} className="grid grid-cols-[minmax(130px,30%)_1fr_80px] items-center gap-3">
              <span>{PHASE_NAMES[phase]}</span>
              <span aria-hidden="true" className="relative h-2.5 rounded-full bg-(--line)">
                {duration !== null && (
                  <span
                    className="absolute inset-y-0 min-w-0.5 rounded-full"
                    style={{
                      left: `${(from / scale) * 100}%`,
                      width: `${(duration / scale) * 100}%`,
                      background: `var(--${token})`,
                    }}
                  />
                )}
              </span>
              <span className="mono text-right">{duration === null ? "n/a" : ms(duration)}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** `live` asks the open browser for everything it still has. A recording has only what was stored. */
export function RequestDetail({
  request,
  live,
  onClose,
}: {
  request: NetworkRequest;
  live: boolean;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>("headers");
  const redirected = request.state === "redirected";
  // The headers are complete once the request has ended.
  const { data, error } = useLoad(`${request.id} ${request.state} ${live}`, async () =>
    live && !redirected ? call("traffic.get", { requestId: request.requestId }) : null,
  );
  const content = () => {
    if (tab === "timing") return <Timing request={request} />;
    if (tab === "headers") return <Headers request={request} full={data} />;
    if (redirected && live) return <Note>This request was redirected. Its next hop has the content.</Note>;
    if (live && !data) return error ? null : <Loading />;
    if (tab === "payload") return <Payload request={request} full={data} />;
    if (data) return <Response full={data} />;
    return (
      <Empty icon="network" title="Content is not recorded">
        <span className="block">Open the page in Lagball to read what each request returns.</span>
        <button type="button" className="mt-3" onClick={() => void inspectPage()}>
          Inspect the page
        </button>
      </Empty>
    );
  };
  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="Selected request">
      <div className="flex items-center gap-2 border-b border-(--line) px-3 py-2">
        <Segmented label="Request details" value={tab} options={TABS} onChange={setTab} />
        <span className="mono min-w-0 flex-1 truncate text-(--muted)" title={request.url}>
          {request.url.split("?")[0]?.split("/").filter(Boolean).at(-1)}
        </span>
        <button type="button" className="px-2!" aria-label="Close request details" title="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-3">
        {error && <ErrorText>{error}</ErrorText>}
        {content()}
      </div>
    </section>
  );
}
