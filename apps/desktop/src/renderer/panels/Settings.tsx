import { useState } from "react";
import { call } from "../api.ts";
import { useStore } from "../store.ts";
import { bytes, DataTable, ErrorText, Field, Heading, Note, Panel, useLoad } from "../ui.tsx";

function Preferences() {
  const { report, note } = useStore();
  const settings = useLoad("settings", () => call("settings.get", {}));
  const [domains, setDomains] = useState<string | null>(null);
  const [warn, setWarn] = useState<number | null>(null);
  if (settings.error) return <ErrorText>{settings.error}</ErrorText>;
  if (!settings.data) return null;
  const text = domains ?? settings.data.firstParty.join("\n");
  const limit = warn ?? settings.data.storageWarnGb;
  const save = () =>
    call("settings.update", {
      firstParty: text.split(/\s+/).filter(Boolean),
      storageWarnGb: limit,
    }).then(() => note("Settings saved"), report);
  return (
    <form
      className="flex max-w-[640px] flex-col gap-3 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Field label="Own domains, one per line. They and their subdomains count as first party">
        <textarea rows={3} placeholder="example.com" value={text} onChange={(e) => setDomains(e.target.value)} />
      </Field>
      <Field label="Warn when stored recordings exceed (GB)">
        <input type="number" min={0.1} step={0.1} value={limit} onChange={(e) => setWarn(Number(e.target.value))} />
      </Field>
      <button type="submit" className="primary w-max">
        Save settings
      </button>
    </form>
  );
}

function Storage() {
  const { projectId, projects, report, note, refreshSessions, sessions } = useStore();
  const [days, setDays] = useState(30);
  // Sizes change when sessions come and go.
  const usage = useLoad(`usage ${sessions.map((s) => `${s.id}${s.state}`).join()}`, () => call("storage.usage", {}));
  const project = projects.find((p) => p.id === projectId);

  async function prune() {
    if (!project) return;
    try {
      const input = { projectId: project.id, olderThanDays: days };
      const found = await call("storage.prune", { ...input, dryRun: true });
      if (!found.sessions) return note("No unpinned session is that old");
      const question = `Delete ${found.sessions} session(s) of "${project.name}" older than ${days} day(s), ${bytes(found.bytes)}? Pinned sessions stay. This cannot be undone.`;
      if (!window.confirm(question)) return;
      const { sessions: count } = await call("storage.prune", { ...input, dryRun: false });
      note(`Deleted ${count} session(s)`);
      await refreshSessions();
    } catch (error) {
      report(error);
    }
  }
  const { data } = usage;
  if (usage.error) return <ErrorText>{usage.error}</ErrorText>;
  if (!data) return null;
  const total = data.artifactBytes + data.databaseBytes;
  return (
    <>
      <Note>
        Recordings {bytes(data.artifactBytes)}, database {bytes(data.databaseBytes)}, free on this disk{" "}
        {bytes(data.freeBytes)}.
      </Note>
      {total > data.warnBytes && (
        <p role="alert" className="m-0 px-3 text-(--warning)">
          Stored data exceeds your limit of {bytes(data.warnBytes)}. Delete old sessions below.
        </p>
      )}
      <DataTable
        label="Storage by project"
        heads={["Project", "Sessions", "Recorded files"]}
        empty="No projects."
        rows={data.projects.map((p) => ({ key: p.projectId, cells: [p.name, p.sessions, bytes(p.bytes)] }))}
      />
      <div className="flex flex-wrap items-end gap-3 p-3">
        <Field label={`Delete sessions of ${project?.name ?? "the project"} older than (days)`}>
          <input type="number" min={0} max={3650} value={days} onChange={(e) => setDays(Number(e.target.value))} />
        </Field>
        <button type="button" className="danger" disabled={!project} onClick={() => void prune()}>
          Delete old sessions
        </button>
        <button
          type="button"
          onClick={() =>
            call("storage.backup", {}).then((b) => note(`Database copied to ${b.path} (${bytes(b.bytes)})`), report)
          }
        >
          Back up the database
        </button>
      </div>
      <Note>
        The backup holds projects, sessions, requests, metrics, budgets and journeys. Traces, profiles, snapshots and
        other recorded files are not in it.
      </Note>
    </>
  );
}

export function Settings() {
  return (
    <Panel title="Settings and storage">
      <Preferences />
      <Heading>Storage</Heading>
      <Storage />
    </Panel>
  );
}
