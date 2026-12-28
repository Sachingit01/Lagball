import { type CommandOutput, EXPORT_FORMATS, RAW_ARTIFACTS } from "@pulse/contracts";
import { useState } from "react";
import { call, readBase64, saveBase64 } from "../api.ts";
import { useStore } from "../store.ts";
import { bytes, Empty, ErrorText, Field, FilePicker, Heading, Note, Panel } from "../ui.tsx";
import { SessionPicker } from "./SessionPicker.tsx";

type Format = (typeof EXPORT_FORMATS)[number];
const FORMATS: Record<Format, string> = {
  html: "HTML report, one self-contained page",
  pdf: "PDF report",
  json: "JSON report data",
  csv: "CSV, one row per metric and session",
  har: "HAR, sanitized requests of one session",
  pulse: "PULSE archive, to open in another PULSE",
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
  if (!projectId) return <Empty>Create a project first.</Empty>;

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
          raw: format === "pulse" ? [...raw] : [],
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
    <Panel title="Reports">
      <SessionPicker />
      <div className="flex flex-wrap items-end gap-3 p-3">
        <Field label="Format">
          <select value={format} onChange={(e) => setFormat(e.target.value as Format)}>
            {EXPORT_FORMATS.map((id) => (
              <option key={id} value={id}>
                {FORMATS[id]}
              </option>
            ))}
          </select>
        </Field>
        <button type="button" className="primary" disabled={busy || !candidateIds.length} onClick={() => void create()}>
          {busy ? "Preparing…" : "Prepare file"}
        </button>
        {!candidateIds.length && <span className="text-(--muted)">Tick at least one candidate session.</span>}
      </div>
      {format === "pulse" && (
        <fieldset className="mx-3 border border-(--line) p-3">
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
        <section aria-label="Prepared file" className="m-3 border border-(--line) p-3">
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
        Nothing is uploaded. Heap snapshots, cookies, bodies and captured source code cannot be exported from PULSE.
      </Note>
      <Heading>Open an archive</Heading>
      <Note>The sessions are added to the current project with new ids. Existing data is not touched.</Note>
      <div className="px-3 pb-3">
        <FilePicker label="PULSE archive" accept=".pulse" onPick={(picked) => void open(picked)} />
      </div>
    </Panel>
  );
}
