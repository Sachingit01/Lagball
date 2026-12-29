import type { Manifest, Session } from "@lagball/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { Icon } from "../icons.tsx";
import { conditionKey, sessionName } from "../sessions.ts";
import { isActive, useStore } from "../store.ts";
import { DataTable, Field, Panel, SessionData } from "../ui.tsx";
import { Badge, Card, type Tone } from "../viz.tsx";

function Details({ manifest }: { manifest: Manifest }) {
  const { config, browser, host, targets, partial } = manifest;
  return (
    <Card title="How it was recorded" className="m-4">
      {partial.length > 0 && (
        <p role="alert" className="mt-0 text-(--warning)">
          Partial recording: {partial.join("; ")}
        </p>
      )}
      <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 [&>dt]:text-(--muted)">
        <dt>URL</dt>
        <dd className="mono m-0 break-all">{manifest.url}</dd>
        <dt>Mode</dt>
        <dd className="m-0">
          {config.mode}, {config.device}, network {config.network}, CPU {config.cpuSlowdown}x, {config.cache} cache,{" "}
          {config.headless ? "headless" : "headed"}
        </dd>
        <dt>Browser</dt>
        <dd className="m-0">
          {browser.product} {browser.version}
        </dd>
        <dt>Host</dt>
        <dd className="m-0">
          {host.os}, {host.cpu} ({host.cores} threads, {host.memoryGiB} GiB)
        </dd>
        <dt>Stopped by</dt>
        <dd className="m-0">
          {manifest.stopReason} after {(manifest.durationMs / 1000).toFixed(1)} s
        </dd>
        <dt>Targets</dt>
        <dd className="mono m-0 break-all">
          {targets.map((t) => (
            <div key={`${t.kind}${t.url}`}>
              {t.kind}: {t.url}
            </div>
          ))}
        </dd>
      </dl>
    </Card>
  );
}

function Labels({ session }: { session: Session }) {
  const { upsertSession, report } = useStore();
  const [label, setLabel] = useState(session.label);
  const [release, setRelease] = useState(session.release);
  return (
    <form
      className="card m-4 mb-0 flex flex-wrap items-end gap-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        call("sessions.update", { id: session.id, label, release }).then(upsertSession, report);
      }}
    >
      <Field label="Session label">
        <input value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <Field label="Release or Git hash (optional)">
        <input value={release} maxLength={200} onChange={(e) => setRelease(e.target.value)} />
      </Field>
      <button type="submit" disabled={label === session.label && release === session.release}>
        Save labels
      </button>
    </form>
  );
}

const STATE_TONES: Partial<Record<Session["state"], Tone>> = {
  completed: "good",
  failed: "danger",
  cancelled: "muted",
};
const SORTS = {
  newest: (a: Session, b: Session) => b.createdAt.localeCompare(a.createdAt),
  oldest: (a: Session, b: Session) => a.createdAt.localeCompare(b.createdAt),
  release: (a: Session, b: Session) => a.release.localeCompare(b.release) || b.createdAt.localeCompare(a.createdAt),
  settings: (a: Session, b: Session) =>
    (conditionKey(a) ?? "").localeCompare(conditionKey(b) ?? "") || b.createdAt.localeCompare(a.createdAt),
};

export function Sessions() {
  const { sessions, sessionId, selectSession, report, refreshSessions, upsertSession } = useStore();
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<keyof typeof SORTS>("newest");
  const current = sessions.find((s) => s.id === sessionId);
  const needle = filter.toLowerCase();
  const rows = sessions
    .filter((s) => `${sessionName(s)} ${s.kind} ${s.conditions?.scenario ?? ""}`.toLowerCase().includes(needle))
    .sort(SORTS[sort]);
  async function remove(id: string) {
    if (!window.confirm("Delete this session and its recorded files? This cannot be undone.")) return;
    try {
      await call("sessions.delete", { id });
      await refreshSessions();
    } catch (error) {
      report(error);
    }
  }
  return (
    <Panel
      view="sessions"
      actions={
        <>
          <input
            type="search"
            aria-label="Filter sessions"
            placeholder="Filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <select
            aria-label="Sort sessions"
            value={sort}
            onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="release">By release</option>
            <option value="settings">Grouped by equal settings</option>
          </select>
        </>
      }
    >
      <DataTable
        label="Sessions"
        heads={["Started", "Kind", "Label", "Release", "State", "Actions"]}
        empty={sessions.length ? "No session matches." : "No sessions for this project yet. Press Record."}
        rows={rows.map((s) => ({
          key: s.id,
          selected: s.id === sessionId,
          cells: [
            <button key="pick" type="button" aria-pressed={s.id === sessionId} onClick={() => selectSession(s.id)}>
              {new Date(s.createdAt).toLocaleString()}
            </button>,
            <span key="kind" className="flex items-center gap-1.5">
              <Icon name={s.kind === "audit" ? "audit" : "record"} size={14} />
              {s.kind}
            </span>,
            s.label,
            s.release,
            <Badge key="state" tone={STATE_TONES[s.state] ?? "accent"}>
              {s.state}
            </Badge>,
            <span key="actions" className="flex gap-2">
              <button
                type="button"
                aria-pressed={s.pinned}
                disabled={isActive(s)}
                onClick={() => call("sessions.update", { id: s.id, pinned: !s.pinned }).then(upsertSession, report)}
              >
                <Icon name="pin" size={13} />
                {s.pinned ? "Pinned" : "Pin as baseline"}
              </button>
              <button type="button" className="danger" disabled={isActive(s)} onClick={() => void remove(s.id)}>
                Delete
              </button>
            </span>,
          ],
        }))}
      />
      {current && !isActive(current) && <Labels key={current.id} session={current} />}
      {sessions.length > 0 && (
        <SessionData
          empty="No manifest for this session (audits keep their settings in the Audit panel)."
          load={async (id) => (await call("sessions.get", { id })).manifest}
        >
          {(manifest) => <Details manifest={manifest} />}
        </SessionData>
      )}
    </Panel>
  );
}
