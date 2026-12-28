import {
  cloneElement,
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { isActive, useCurrentSession } from "./store.ts";

export const ms = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "n/a"
    : value >= 10_000
      ? `${(value / 1000).toFixed(1)} s`
      : `${value.toFixed(value < 10 ? 2 : 0)} ms`;
export const bytes = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "n/a"
    : value < 1024
      ? `${value} B`
      : value < 1024 ** 2
        ? `${(value / 1024).toFixed(1)} KB`
        : `${(value / 1024 ** 2).toFixed(1)} MB`;

export function Panel({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-(--line) px-3 py-1.5">
        <h2 className="m-0 text-[13px] font-semibold">{title}</h2>
        <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </section>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="m-0 p-4 text-(--muted)">{children}</p>;
export const ErrorText = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="m-0 p-3 text-(--danger)">
    {children}
  </p>
);
export function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-(--muted)">
        {label}
      </label>
      {cloneElement(children, { id })}
    </div>
  );
}

/** Stable keys for lists whose entries can repeat: the content plus how often it occurred so far. */
export function keyed<T>(list: readonly T[], identify: (item: T) => string): { key: string; item: T }[] {
  const seen = new Map<string, number>();
  return list.map((item) => {
    const id = identify(item);
    const nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    return { key: `${id}#${nth}`, item };
  });
}

/** Data for the selected session. Reloads when the session or its state changes. */
export function SessionData<T>({
  load,
  deps = "",
  empty,
  children,
}: {
  load: (sessionId: string) => Promise<T | null>;
  deps?: string;
  empty: string;
  children: (data: T, sessionId: string) => ReactNode;
}) {
  const session = useCurrentSession();
  const [result, setResult] = useState<{ key: string; data?: T | null; error?: string }>({ key: "" });
  const id = session?.id;
  const done = session ? !isActive(session) : false;
  const key = `${id}|${session?.state}|${deps}`;
  // `key` covers every input of `load`, so a new closure alone does not reload.
  const loadLatest = useEffectEvent(load);
  useEffect(() => {
    if (!id || !done) return;
    let current = true;
    loadLatest(id).then(
      (data) => current && setResult({ key, data }),
      (error: Error) => current && setResult({ key, error: error.message }),
    );
    return () => {
      current = false;
    };
  }, [key, id, done]);

  if (!session) return <Empty>No session selected. Record or audit a page first.</Empty>;
  if (!done) return <Empty>Session is {session.state}. Results appear when it finishes.</Empty>;
  // Stale data of the same session stays visible while a new query for it runs.
  if (!result.key.startsWith(`${id}|`)) return <Empty>Loading…</Empty>;
  if (result.error) return <ErrorText>{result.error}</ErrorText>;
  if (result.data === null || result.data === undefined) return <Empty>{empty}</Empty>;
  return <>{children(result.data, session.id)}</>;
}

/** A canvas that redraws at device pixel ratio when its size or `draw` changes. */
export function Canvas({
  draw,
  height,
  label,
  ...handlers
}: {
  draw: (context: CanvasRenderingContext2D, width: number, height: number, color: (token: string) => string) => void;
  height: number;
  label: string;
} & Omit<React.CanvasHTMLAttributes<HTMLCanvasElement>, "height">) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const measure = useCallback(() => setWidth(ref.current?.clientWidth ?? 0), []);
  useEffect(() => {
    const observer = new ResizeObserver(measure);
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [measure]);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || width === 0) return;
    const scale = window.devicePixelRatio;
    canvas.width = width * scale;
    canvas.height = height * scale;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    context.font = "11px system-ui";
    context.textBaseline = "middle";
    const style = getComputedStyle(document.documentElement);
    draw(context, width, height, (token) => style.getPropertyValue(`--${token}`));
  });
  return <canvas ref={ref} role="img" aria-label={label} style={{ width: "100%", height }} {...handlers} />;
}

/** Data that belongs to the project rather than to one session. `key` lists every input of `load`. */
export function useLoad<T>(key: string, load: () => Promise<T>): { data: T | null; error: string; reload: () => void } {
  const [state, setState] = useState<{ key: string; data: T | null; error: string }>({
    key: "",
    data: null,
    error: "",
  });
  const [turn, setTurn] = useState(0);
  const request = `${key}|${turn}`;
  const loadLatest = useEffectEvent(load);
  useEffect(() => {
    let current = true;
    loadLatest().then(
      (data) => current && setState({ key: request, data, error: "" }),
      (error: Error) => current && setState({ key: request, data: null, error: error.message }),
    );
    return () => {
      current = false;
    };
  }, [request]);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  // Data of another key is never shown under the new one; after a reload the old data stays until the new arrives.
  const fresh = state.key.startsWith(`${key}|`);
  return { data: fresh ? state.data : null, error: fresh ? state.error : "", reload };
}

const PAGE = 200;
export interface Row {
  readonly key: string;
  readonly cells: readonly ReactNode[];
  readonly selected?: boolean;
}
export function DataTable({
  label,
  heads,
  rows,
  empty = "Nothing recorded.",
}: {
  label: string;
  heads: readonly string[];
  rows: readonly Row[];
  empty?: string;
}) {
  const [shown, setShown] = useState(PAGE);
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table aria-label={label}>
        <thead>
          <tr>
            {heads.map((head) => (
              <th key={head} scope="col">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, shown).map((row) => (
            <tr key={row.key} aria-selected={row.selected ?? false} className={row.selected ? "bg-(--surface)" : ""}>
              {row.cells.map((cell, i) => (
                <td key={heads[i]}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > shown && (
        <button type="button" className="m-2" onClick={() => setShown(shown + PAGE)}>
          Show more ({rows.length - shown} left)
        </button>
      )}
    </div>
  );
}

export const Heading = ({ children }: { children: ReactNode }) => (
  <h3 className="m-0 px-3 pt-4 pb-1 text-[13px]">{children}</h3>
);
export const Note = ({ children }: { children: ReactNode }) => (
  <p className="m-0 max-w-[900px] px-3 py-2 text-(--muted)">{children}</p>
);

/** A small line chart. The text equivalent is the caption, and callers keep a table beside it. */
export function LineChart({
  label,
  points,
  format,
}: {
  label: string;
  points: readonly { readonly x: number; readonly y: number }[];
  format: (value: number) => string;
}) {
  const ys = points.map((p) => p.y);
  const top = Math.max(...ys, 0);
  return (
    <figure className="m-0 px-3 py-2">
      <figcaption className="text-(--muted)">
        {label}: lowest {format(Math.min(...ys))}, highest {format(Math.max(...ys))}, last {format(ys.at(-1) ?? 0)}. The
        axis starts at zero.
      </figcaption>
      <Canvas
        height={90}
        label={label}
        draw={(context, width, height, color) => {
          const first = points[0]?.x ?? 0;
          const span = (points.at(-1)?.x ?? 1) - first || 1;
          const at = (p: { x: number; y: number }): [number, number] => [
            6 + ((p.x - first) / span) * (width - 12),
            height - 6 - (top ? p.y / top : 0) * (height - 12),
          ];
          context.strokeStyle = color("line");
          context.strokeRect(0.5, 0.5, width - 1, height - 1);
          context.strokeStyle = context.fillStyle = color("accent");
          context.beginPath();
          for (const p of points) context.lineTo(...at(p));
          context.stroke();
          if (points.length <= 100) for (const p of points) context.fillRect(at(p)[0] - 2, at(p)[1] - 2, 4, 4);
        }}
      />
    </figure>
  );
}

export function FilePicker({ label, accept, onPick }: { label: string; accept: string; onPick: (file: File) => void }) {
  return (
    <Field label={label}>
      <input
        type="file"
        accept={accept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // the same file can be picked again
          if (file) onPick(file);
        }}
      />
    </Field>
  );
}
