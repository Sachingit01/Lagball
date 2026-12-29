import { type CommandOutput, EXPORT_FORMATS, RAW_ARTIFACTS } from "@lagball/contracts";
import { useState } from "react";
import { call, readBase64, saveBase64 } from "../api.ts";
import type { IconName } from "../icons.tsx";
import { useStore } from "../store.ts";
import { bytes, ErrorText, FilePicker, Heading, NoProject, Note, Panel } from "../ui.tsx";
import { Choices } from "../viz.tsx";
import { SessionPicker } from "./SessionPicker.tsx";

type Format = (typeof EXPORT_FORMATS)[number];
const FORMATS: Record<Format, readonly [string, string, IconName]> = {
  html: ["HTML report", "One self-contained page for the browser", "browser"],
  pdf: ["PDF report", "To print or send", "reports"],
  json: ["JSON", "The data of the report, for scripts", "console"],
  csv: ["CSV", "One row per metric and session", "tabs"],
  har: ["HAR", "Sanitized requests of one session", "network"],
  lagball: ["Lagball archive", "To open in another Lagball", "application"],
};
const RAW: Record<(typeof RAW_ARTIFACTS)[number], string> = {
  "trace.json": "Raw trace (URLs, script names and page details, not redacted)",
  "profile.cpuprofile": "Raw CPU profile (script URLs, not redacted)",
  "lighthouse.json": "Raw Lighthouse report (page screenshots, not redacted)",
  "screenshots.json": "Screenshots (anything the page showed)",
};

export function Reports() {
  const { projectId, baselineIds, candidateIds, report, note, refreshSessions } = useStore();
  const [format, setFormat] = useState<Format>("html");
  const [raw, setRaw] = useState<readonly (typeof RAW_ARTIFACTS)[number][]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [file, setFile] = useState<CommandOutput<"exports.create"> | null>(null);
  if (!projectId) return <NoProject view="reports" />;

  async function create() {
    setBusy(true);
    setError("");
    setFile(null);
    try {
      setFile(
        await call("exports.create", {
          sessionIds: [...candidateIds],
          baselineIds: [...baselineIds],
          format,
          raw: format === "lagball" ? [...raw] : [],
        }),
      );
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function open(picked: File) {
    if (!projectId) return;
    try {
      const sessions = await call("archives.import", { projectId, base64: await readBase64(picked) });
      note(`Imported ${sessions.length} session(s)`);
      await refreshSessions();
    } catch (cause) {
      report(cause);
      setError((cause as Error).message);
    }
  }
  return (
    <Panel view="reports">
      <SessionPicker />
      <div className="px-4 pt-4">
        <Choices
          label="Format"
          value={format}
          options={EXPORT_FORMATS.map((id) => {
            const [title, text, icon] = FORMATS[id];
            return { id, title, text, icon };
          })}
          onChange={setFormat}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3 p-4">
        <button type="button" className="primary" disabled={busy || !candidateIds.length} onClick={() => void create()}>
          {busy ? "Preparing…" : "Prepare file"}
        </button>
        {!candidateIds.length && <span className="text-(--muted)">Tick at least one candidate session.</span>}
      </div>
      {format === "lagball" && (
        <fieldset className="card mx-4 p-4">
          <legend>Also include raw files (review them before sharing)</legend>
          {RAW_ARTIFACTS.map((name) => (
            <label key={name} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={raw.includes(name)}
                onChange={(e) => setRaw(e.target.checked ? [...raw, name] : raw.filter((r) => r !== name))}
              />
              {RAW[name]}
            </label>
          ))}
        </fieldset>
      )}
      {error && <ErrorText>{error}</ErrorText>}
      {file && (
        <section aria-label="Prepared file" className="card m-4 p-4">
          <strong>{file.fileName}</strong>, {bytes(file.bytes)}
          <ul className="my-2 pl-5">
            {file.contents.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <button type="button" className="primary" onClick={() => saveBase64(file)}>
            Save file
          </button>
        </section>
      )}
      <Note>
        Nothing is uploaded. Heap snapshots, cookies, bodies and captured source code cannot be exported from Lagball.
      </Note>
      <Heading>Open an archive</Heading>
      <Note>The sessions are added to the current project with new ids. Existing data is not touched.</Note>
      <div className="px-4 pb-4">
        <FilePicker label="Lagball archive" accept=".lagball,.pulse" onPick={(picked) => void open(picked)} />
      </div>
    </Panel>
  );
}
