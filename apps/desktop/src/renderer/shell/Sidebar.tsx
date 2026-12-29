// The only navigation: every view once, grouped by the step of the work it belongs to.
import type { KeyboardEvent } from "react";
import { TOOLS, useDebug } from "../debug.ts";
import { Icon, type IconName } from "../icons.tsx";
import { useActiveSession } from "../store.ts";
import { openPanel, PANELS, type PanelId, useShell } from "../workspace.tsx";

const GROUPS: readonly (readonly [string, readonly Exclude<PanelId, "inspector" | "log">[]])[] = [
  ["Measure", ["projects", "record", "sessions"]],
  ["Diagnose", ["findings", "live", "network", "timeline", "cpu", "audit"]],
  ["Deep dive", ["rendering", "memory", "coverage", "resources"]],
  ["Verify", ["journeys", "experiments", "compare", "budgets", "reports"]],
];

/** Up and down move through the list, so that it takes one Tab to pass it and no more to use it. */
function arrows(event: KeyboardEvent<HTMLElement>): void {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const items = [...event.currentTarget.querySelectorAll("button")];
  const next = items[items.indexOf(document.activeElement as HTMLButtonElement) + step];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

export function Sidebar({ ready }: { ready: boolean }) {
  const { current, sidebar, closed } = useShell();
  const recording = useActiveSession()?.kind === "recording";
  const debugging = useDebug((s) => s.state !== null);
  // A tool that was split off the Browser view still belongs to it.
  const at = current !== "network" && (TOOLS as readonly string[]).includes(current) ? "browser" : current;
  const toggle = (title: string) =>
    useShell.setState({ closed: closed.includes(title) ? closed.filter((t) => t !== title) : [...closed, title] });
  const item = (id: PanelId & IconName) => {
    const live = (id === "live" && recording) || (id === "browser" && debugging);
    return (
      <button
        key={id}
        type="button"
        disabled={!ready}
        className="quiet nav shrink-0"
        aria-current={at === id ? "page" : undefined}
        title={`${PANELS[id].title}: ${PANELS[id].hint}`}
        onClick={() => openPanel(id)}
      >
        <Icon name={id} />
        <span className="label truncate">{PANELS[id].title}</span>
        {live && <span aria-hidden="true" className="recording ml-auto size-1.5 shrink-0 rounded-full bg-(--accent)" />}
      </button>
    );
  };
  return (
    <nav
      aria-label="Modules"
      data-collapsed={!sidebar}
      className="sidebar flex shrink-0 flex-col gap-1 overflow-x-hidden overflow-y-auto px-2 pt-0.5 pb-1"
      onKeyDown={arrows}
    >
      {item("overview")}
      {item("browser")}
      {GROUPS.map(([title, ids]) => {
        // The view that is open stays visible, also in a closed group.
        const shown = closed.includes(title) && sidebar ? ids.filter((id) => id === current) : ids;
        return (
          // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, not for navigation
          <div key={title} role="group" aria-label={title} className="flex flex-col gap-px">
            <button
              type="button"
              className="quiet group shrink-0"
              aria-expanded={!closed.includes(title)}
              onClick={() => toggle(title)}
            >
              {title}
              <span className={`transition-transform ${closed.includes(title) ? "-rotate-90" : ""}`}>
                <Icon name="chevron" size={12} />
              </span>
            </button>
            {shown.map(item)}
          </div>
        );
      })}
      <div className="mt-auto flex flex-col border-t border-(--line) pt-1.5">{item("settings")}</div>
    </nav>
  );
}
