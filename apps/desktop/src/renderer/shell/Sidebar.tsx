// The only navigation: every view once, grouped by the step of the work it belongs to.
import type { KeyboardEvent } from "react";
import { Icon, type IconName } from "../icons.tsx";
import { openPanel, PANELS, type PanelId, useShell } from "../workspace.tsx";

const GROUPS: readonly (readonly [string, readonly Exclude<PanelId, "inspector" | "log">[]])[] = [
  ["Capture", ["projects", "record", "sessions"]],
  ["Diagnose", ["findings", "live", "network", "timeline", "cpu", "audit"]],
  ["Labs", ["rendering", "memory", "coverage", "resources"]],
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
  const { current, sidebar } = useShell();
  const item = (id: PanelId & IconName) => (
    <button
      key={id}
      type="button"
      disabled={!ready}
      className="quiet nav shrink-0"
      aria-current={current === id ? "page" : undefined}
      title={PANELS[id].title}
      onClick={() => openPanel(id)}
    >
      <Icon name={id} />
      <span className="label truncate">{PANELS[id].title}</span>
    </button>
  );
  return (
    <nav
      aria-label="Modules"
      data-collapsed={!sidebar}
      className="sidebar flex shrink-0 flex-col overflow-x-hidden overflow-y-auto border-r border-(--line) bg-(--surface) p-1.5"
      onKeyDown={arrows}
    >
      {GROUPS.map(([title, ids]) => (
        // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, not for navigation
        <div key={title} role="group" aria-label={title} className="mb-1.5 flex flex-col gap-px">
          <div aria-hidden="true" className="label px-2.5 pt-1.5 pb-1 text-[11px] font-semibold text-(--muted)">
            {title}
          </div>
          {ids.map(item)}
        </div>
      ))}
      <div className="mt-auto flex flex-col border-t border-(--line) pt-1.5">{item("settings")}</div>
    </nav>
  );
}
