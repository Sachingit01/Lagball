import { type KeyboardEvent, type RefObject, useState } from "react";
import { Icon } from "../icons.tsx";
import type { Command } from "./commands.ts";

export function Palette({ commands, dialog }: { commands: Command[]; dialog: RefObject<HTMLDialogElement | null> }) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const words = query.toLowerCase().split(/\s+/);
  const matches = commands.filter((c) => c.enabled && words.every((w) => c.name.toLowerCase().includes(w)));
  const chosen = Math.min(at, matches.length - 1);
  const run = (command: Command | undefined) => {
    dialog.current?.close();
    command?.run();
  };
  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || !matches.length) return;
    event.preventDefault();
    const next = (chosen + step + matches.length) % matches.length;
    setAt(next);
    document.getElementById(`command-${next}`)?.scrollIntoView({ block: "nearest" });
  };
  return (
    <dialog
      ref={dialog}
      aria-label="Command palette"
      className="mx-auto mt-[12vh] w-[580px] overflow-hidden max-w-[92vw] p-0"
      onClose={() => {
        setQuery("");
        setAt(0);
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(matches[chosen]);
        }}
      >
        <div className="flex items-center border-b border-(--line) pl-4 text-(--muted)">
          <Icon name="search" />
          <input
            className="min-h-12! w-full rounded-none! border-0! bg-transparent! px-3! text-[15px] text-(--text) outline-none!"
            role="combobox"
            aria-label="Search commands"
            aria-expanded="true"
            aria-controls="commands"
            aria-activedescendant={matches.length ? `command-${chosen}` : undefined}
            placeholder="Search views and actions"
            value={query}
            onKeyDown={onKey}
            onChange={(e) => {
              setQuery(e.target.value);
              setAt(0);
            }}
          />
        </div>
      </form>
      <div id="commands" role="listbox" aria-label="Commands" className="m-0 max-h-[50vh] overflow-auto p-1.5">
        {matches.map((c, i) => (
          <button
            key={c.name}
            id={`command-${i}`}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={i === chosen}
            className={`quiet flex w-full justify-between! text-left ${i === chosen ? "bg-(--accent)/14!" : ""}`}
            onClick={() => run(c)}
          >
            <span className="flex items-center gap-2.5">
              <span className="text-(--muted)">
                <Icon name={c.icon} />
              </span>
              {c.name}
            </span>
            <kbd className="text-[11px] text-(--muted)">{c.key}</kbd>
          </button>
        ))}
        {!matches.length && <p className="m-0 p-3 text-(--muted)">Nothing matches.</p>}
      </div>
      <p className="m-0 border-t border-(--line) px-4 py-1.5 text-[12px] text-(--muted)">
        Arrow keys move, Enter runs, Esc closes.
      </p>
    </dialog>
  );
}
