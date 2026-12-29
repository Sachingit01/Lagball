// "Fix with AI": the problems of a session, or of the open page, as text for any AI assistant.
// Lagball sends nothing anywhere: the text only reaches the clipboard.
import { buildIssues, conditionLine, pageContext, promptOf } from "@lagball/analysis";
import type { Issue, IssueReport } from "@lagball/contracts";
import { useCallback, useEffect, useState } from "react";
import { create } from "zustand";
import { call } from "../api.ts";
import { useDebug } from "../debug.ts";
import { Icon } from "../icons.tsx";
import { placesOf } from "../panels/Findings.tsx";
import { isActive, useCurrentSession, useStore } from "../store.ts";
import { Empty, ErrorText, Loading, useLoad } from "../ui.tsx";
import { Badge, Segmented, type Tone } from "../viz.tsx";
import { PANELS, type PanelId } from "../workspace.tsx";

interface Opened {
  readonly view: PanelId;
  /** The issue to show first. */
  readonly ruleId: string | null;
  /** The page in the debug browser instead of the selected session. */
  readonly live: boolean;
}
const useFix = create<{ opened: Opened | null }>(() => ({ opened: null }));
export const openFix = (view: PanelId, ruleId: string | null = null, live = false) =>
  useFix.setState({ opened: { view, ruleId, live } });
const close = () => useFix.setState({ opened: null });

const LEVELS: Record<Issue["level"], { tone: Tone; text: string }> = {
  critical: { tone: "danger", text: "Critical" },
  high: { tone: "warning", text: "High" },
  medium: { tone: "network", text: "Medium" },
  low: { tone: "muted", text: "Low" },
};

/** The same button in every view. With a rule it opens that one problem. */
export function FixWithAi({
  view,
  live = false,
  compact = false,
  ...problem
}: {
  view: PanelId;
  live?: boolean;
  compact?: boolean;
} & ({ ruleId: string; title: string } | { ruleId?: never; title?: never })) {
  const session = useCurrentSession();
  const debugging = useDebug((s) => s.state !== null);
  if (live ? !debugging : !session || isActive(session)) return null;
  return (
    <button
      type="button"
      className={compact ? "quiet shrink-0 px-2!" : ""}
      aria-label={problem.title ? `Fix with AI: ${problem.title}` : undefined}
      title="Copy a prompt for an AI assistant"
      onClick={() => openFix(view, problem.ruleId ?? null, live)}
    >
      <Icon name="ai" size={14} />
      Fix with AI
    </button>
  );
}

async function liveReport(): Promise<IssueReport> {
  const { state, entries } = useDebug.getState();
  if (!state) throw new Error("The page was closed.");
  const requests = await call("traffic.list", {});
  const errors = entries
    .filter((e) => e.level === "error" && e.kind !== "input" && e.kind !== "result")
    .map((e) => ({ text: e.values.map((v) => v.text).join(" "), place: e.place }));
  const evidence = { telemetry: null, requests, audit: null, errors };
  return {
    context: pageContext(
      state.url,
      ["Open in the debug browser of Lagball, not a recording", conditionLine(state.conditions)],
      evidence,
    ),
    issues: buildIssues(evidence),
  };
}

function CopyButton({ text, label, primary = false }: { text: string; label: string; primary?: boolean }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2_000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      className={primary ? "primary" : ""}
      onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), useStore.getState().report)}
    >
      <Icon name={copied ? "good" : "copy"} size={14} />
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </button>
  );
}

/** A Lighthouse check that axe reports too is listed once, under axe. */
const nameOf = (ruleId: string) => ruleId.replace(/^(axe|lighthouse)-/, "");

function Issues({ report: { context, issues }, first }: { report: IssueReport; first: string | null }) {
  const [ruleId, setRuleId] = useState(first);
  const chosen =
    issues.find((i) => i.ruleId === ruleId) ??
    issues.find((i) => ruleId !== null && nameOf(i.ruleId) === nameOf(ruleId)) ??
    issues[0];
  if (!chosen) {
    return (
      <Empty icon="good" title="No problem found here">
        No rule fired, so there is nothing to copy. That does not prove the page has no problems.
      </Empty>
    );
  }
  const prompt = promptOf(context, [chosen]);
  return (
    <>
      <div className="flex min-h-0 flex-1">
        <ul
          aria-label="Problems"
          className="m-0 flex w-[290px] shrink-0 list-none flex-col gap-1 overflow-auto border-r border-(--line) p-2"
        >
          {issues.map((issue) => (
            <li key={issue.ruleId}>
              <button
                type="button"
                className="quiet w-full flex-col items-start! gap-1! px-2.5! py-2! text-left whitespace-normal!"
                aria-pressed={issue === chosen}
                onClick={() => setRuleId(issue.ruleId)}
              >
                <Badge tone={LEVELS[issue.level].tone}>{LEVELS[issue.level].text}</Badge>
                <span className="break-words">{issue.title}</span>
              </button>
            </li>
          ))}
        </ul>
        <section
          aria-label="Prompt"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable text must be reachable by keyboard
          tabIndex={0}
          className="min-w-0 flex-1 overflow-auto bg-(--base) p-4"
        >
          <pre className="mono m-0 whitespace-pre-wrap break-words">{prompt}</pre>
        </section>
      </div>
      <footer className="flex flex-wrap items-center gap-2 border-t border-(--line) px-4 py-3">
        <p className="m-0 mr-auto max-w-[60ch] text-[12px] text-(--muted)">
          Works with any AI assistant. Lagball sends nothing. The text holds addresses and code of the page, so read it
          before you share it.
        </p>
        <CopyButton label={`Copy all issues (${issues.length})`} text={promptOf(context, issues)} />
        <CopyButton key={chosen.ruleId} primary label="Copy AI prompt" text={prompt} />
      </footer>
    </>
  );
}

function Content({ opened: { view, ruleId, live } }: { opened: Opened }) {
  const session = useCurrentSession();
  const scoped = !live && view !== "findings";
  const [scope, setScope] = useState<"view" | "all">(scoped ? "view" : "all");
  const { data, error } = useLoad(`issues ${live} ${session?.id}`, async () => {
    if (live) return liveReport();
    if (!session) throw new Error("No session is selected.");
    return call("issues.list", { sessionId: session.id });
  });
  const shown = data && {
    ...data,
    issues: scope === "all" ? data.issues : data.issues.filter((i) => placesOf(i).includes(view)),
  };
  return (
    <>
      <header className="flex flex-wrap items-center gap-3 border-b border-(--line) py-3 pr-12 pl-4">
        <div className="mr-auto">
          <h2 id="fix-title" className="title m-0 text-[17px]">
            Fix with AI
          </h2>
          <p className="m-0 text-(--muted)">
            {live ? "Problems of the open page" : "Problems of the selected session"}, with their evidence, ready to
            paste
          </p>
        </div>
        {scoped && (
          <Segmented
            label="Problems to show"
            value={scope}
            options={[
              ["view", PANELS[view].title],
              ["all", "Whole session"],
            ]}
            onChange={setScope}
          />
        )}
      </header>
      {error ? (
        <ErrorText>{error}</ErrorText>
      ) : shown ? (
        <Issues key={scope} report={shown} first={ruleId} />
      ) : (
        <Loading />
      )}
      <button type="button" className="quiet absolute! top-3 right-3 px-1.5!" aria-label="Close" onClick={close}>
        <Icon name="close" size={14} />
      </button>
    </>
  );
}

export function AiFix() {
  const opened = useFix((s) => s.opened);
  const show = useCallback((dialog: HTMLDialogElement | null) => {
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  if (!opened) return null;
  return (
    <dialog
      ref={show}
      aria-labelledby="fix-title"
      className="m-auto h-[min(720px,86vh)] w-[min(1040px,92vw)] flex-col overflow-hidden p-0 open:flex"
      onClose={close}
    >
      <Content opened={opened} />
    </dialog>
  );
}
