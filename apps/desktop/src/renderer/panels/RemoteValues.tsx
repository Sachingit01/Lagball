// A value of the page, which can be opened level by level as long as the page keeps it.
import type { RemoteValue } from "@lagball/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { ErrorText, keyed, useLoad } from "../ui.tsx";

const COLORS: Record<string, string> = {
  number: "text-(--network)",
  bigint: "text-(--network)",
  boolean: "text-(--network)",
  error: "text-(--danger)",
  undefined: "text-(--muted)",
  null: "text-(--muted)",
  accessor: "text-(--muted)",
  note: "text-(--muted)",
};

function Properties({ objectId }: { objectId: string }) {
  const { data, error } = useLoad(objectId, () => call("debug.properties", { objectId }));
  if (error) return <ErrorText>{error}</ErrorText>;
  return (
    <ul className="m-0 list-none border-l border-(--line) py-0.5 pl-4">
      {data?.length === 0 && <li className="text-(--muted)">No properties</li>}
      {/* Names repeat in a scope that shadows itself. */}
      {keyed(data ?? [], (p) => p.name).map(({ key, item }) => (
        <li key={key}>
          <Remote name={item.name} value={item.value} />
        </li>
      ))}
    </ul>
  );
}

export function Remote({ value, name }: { value: RemoteValue; name?: string }) {
  const [open, setOpen] = useState(false);
  const { objectId } = value;
  const text = (
    <>
      {name !== undefined && <span className="text-(--rendering)">{name}: </span>}
      <span className={COLORS[value.type] ?? ""}>
        {name !== undefined && value.type === "string" ? JSON.stringify(value.text) : value.text}
      </span>
    </>
  );
  if (!objectId) return <span className="mono whitespace-pre-wrap break-all">{text}</span>;
  return (
    <span className="mono">
      <button
        type="button"
        aria-expanded={open}
        className="inline! min-h-0! border-0! bg-transparent! p-0! text-left whitespace-pre-wrap break-all"
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true" className="text-(--muted)">
          {open ? "▾ " : "▸ "}
        </span>
        {text}
      </button>
      {open && <Properties objectId={objectId} />}
    </span>
  );
}
