import { useStore } from "../store.ts";
import { Empty, keyed, Panel } from "../ui.tsx";

export function Log() {
  const log = useStore((s) => s.log);
  return (
    <Panel title="Log">
      {log.length === 0 ? (
        <Empty>No messages.</Empty>
      ) : (
        <ul className="mono m-0 list-none px-3" aria-live="polite">
          {keyed(log, (line) => line).map(({ key, item }) => (
            <li key={key}>{item}</li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
