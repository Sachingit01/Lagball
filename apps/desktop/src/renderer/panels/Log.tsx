import { useStore } from "../store.ts";
import { Empty, keyed, Panel } from "../ui.tsx";

export function Log() {
  const log = useStore((s) => s.log);
  return (
    <Panel view="log">
      {log.length === 0 ? (
        <Empty>No messages yet. What Lagball does and what fails is written here.</Empty>
      ) : (
        <ul className="mono m-0 list-none px-4 py-2" aria-live="polite">
          {keyed(log, (line) => line).map(({ key, item }) => (
            <li key={key} className={`py-0.5 break-words ${item.includes("Error:") ? "text-(--danger)" : ""}`}>
              {item}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
