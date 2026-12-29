import { useState } from "react";
import { call } from "../api.ts";
import { Icon } from "../icons.tsx";
import { useStore } from "../store.ts";
import { bytes, DataTable, ErrorText, Field, Panel, useLoad } from "../ui.tsx";
import { Bar, Breakdown, Card } from "../viz.tsx";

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
      className="flex max-w-[640px] flex-col gap-3"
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
      <Breakdown
        label="Use of the warning limit"
        format={bytes}
        parts={[
          { label: "Recordings", value: data.artifactBytes, token: "network" },
          { label: "Database", value: data.databaseBytes, token: "memory" },
          { label: "Left", value: Math.max(0, data.warnBytes - total), token: "muted" },
        ]}
      />
      <p className="mt-2 mb-4 text-(--muted)">
        The bar shows your limit of {bytes(data.warnBytes)}. {bytes(data.freeBytes)} are free on this disk.
      </p>
      {total > data.warnBytes && (
        <p role="alert" className="mt-0 flex items-start gap-2 text-(--warning)">
          <Icon name="warning" />
          Stored data exceeds your limit of {bytes(data.warnBytes)}. Delete old sessions below.
        </p>
      )}
      <DataTable
        label="Storage by project"
        heads={["Project", "Sessions", "Recorded files"]}
        empty="No projects."
        rows={data.projects.map((p) => ({
          key: p.projectId,
          cells: [
            p.name,
            p.sessions,
            <Bar key="size" value={p.bytes} max={data.artifactBytes}>
              {bytes(p.bytes)}
            </Bar>,
          ],
        }))}
      />
      <div className="flex flex-wrap items-end gap-3 py-4">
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
      <p className="m-0 max-w-[78ch] text-(--muted)">
        The backup holds projects, sessions, requests, metrics, budgets and journeys. Traces, profiles, snapshots and
        other recorded files are not in it.
      </p>
    </>
  );
}

export function Settings() {
  return (
    <Panel view="settings">
      <div className="mx-auto flex max-w-[980px] flex-col gap-3 p-4">
        <Card title="Preferences">
          <Preferences />
        </Card>
        <Card title="Storage" hint="Everything Lagball keeps is on this computer">
          <Storage />
        </Card>
      </div>
    </Panel>
  );
}
