import type { Annotation } from "@lagball/contracts";
import { type FormEvent, useEffect, useState } from "react";
import { call } from "../api.ts";
import { useStore } from "../store.ts";
import { ms } from "../ui.tsx";

/** Notes pinned to a time range of one session. */
export function Annotations({ sessionId }: { sessionId: string }) {
  const { selection, select, report } = useStore();
  const [list, setList] = useState<Annotation[]>([]);
  const [text, setText] = useState("");
  useEffect(() => {
    call("annotations.list", { sessionId }).then(setList, report);
  }, [sessionId, report]);
  const reload = async () => setList(await call("annotations.list", { sessionId }));
  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!selection.range) return;
    const [startMs, endMs] = selection.range;
    call("annotations.create", { sessionId, startMs, endMs, text }).then(() => {
      setText("");
      return reload();
    }, report);
  };
  return (
    <div className="px-4 pb-4">
      <form onSubmit={add} className="flex items-center gap-2">
        <input
          aria-label="Annotation text"
          required
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Note for the selected range"
          size={40}
        />
        <button type="submit" disabled={!selection.range}>
          Add annotation
        </button>
      </form>
      <ul className="m-0 list-none p-0">
        {list.map((a) => (
          <li key={a.id} className="mt-1 flex items-center gap-2">
            <button
              type="button"
              className="mono"
              onClick={() => select({ range: [a.startMs, a.endMs], requestId: null })}
            >
              {ms(a.startMs)}
            </button>
            <span>{a.text}</span>
            <button
              type="button"
              className="danger"
              aria-label={`Delete annotation ${a.text}`}
              onClick={() => call("annotations.delete", { id: a.id }).then(reload, report)}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
