import {
  cloneElement,
  createContext,
  type ReactElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Icon, type IconName } from "./icons.tsx";
import { isActive, useCurrentSession } from "./store.ts";
import { openPanel, PANELS, type PanelId } from "./workspace.tsx";

export const ms = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "n/a"
    : value === 0
      ? "0 ms"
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
        : value < 1024 ** 3
          ? `${(value / 1024 ** 2).toFixed(1)} MB`
          : `${(value / 1024 ** 3).toFixed(1)} GB`;

/** True inside the browser workspace, whose tabs already name the view. */
export const Embedded = createContext(false);

/** The frame of every view: its name, what it is for, its actions and its content. */
export function Panel({
  view,
  title = PANELS[view].title,
  actions,
  children,
}: {
  view: PanelId;
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const embedded = useContext(Embedded);
  return (
    <section aria-label={title} className={`@container flex h-full flex-col ${embedded ? "" : "view"}`}>
      {(!embedded || actions) && (
        <header className="panel-header flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-(--line) px-4 py-2">
          {!embedded && (
            <div className="panel-title flex min-w-0 flex-wrap items-baseline gap-x-3">
              <h2 className="title m-0 text-[16px]">{title}</h2>
              <p className="m-0 hidden text-(--muted) @min-[640px]:block">{PANELS[view].hint}</p>
            </div>
          )}
          <div className="panel-actions ml-auto flex flex-wrap items-center gap-2">{actions}</div>
        </header>
      )}
      <div className="relative min-h-0 flex-1 overflow-auto">{children}</div>
    </section>
  );
}

/** An empty view says what to do next, and offers it when that is another view. */
export const Empty = ({
  children,
  title,
  icon,
  action,
}: {
  children: ReactNode;
  title?: string;
  icon?: IconName;
  action?: { label: string; run: () => void };
}) => (
  <div
    className={`flex flex-col gap-2 p-4 ${icon ? "blank grid-lines items-center px-6 py-14 text-center" : "items-start"}`}
  >
    {icon && (
      <span className="mb-1 grid size-12 place-items-center rounded-2xl border border-(--line) bg-(--surface) text-(--accent)">
        <Icon name={icon} size={22} />
      </span>
    )}
    {title && <p className="title m-0 text-[15px]">{title}</p>}
    <p className="m-0 max-w-[56ch] text-(--muted)">{children}</p>
    {action && (
      <button type="button" className="mt-1" onClick={action.run}>
        {action.label}
        <Icon name="arrow" size={13} />
      </button>
    )}
  </div>
);
/** For views that belong to a project, while there is none. */
export const NoProject = ({ view }: { view: PanelId }) => (
  <Panel view={view}>
    <Empty
      icon="projects"
      title="No project yet"
      action={{ label: "Start with an address", run: () => openPanel("overview") }}
    >
      A project keeps the sessions of one site together. Entering an address creates one.
    </Empty>
  </Panel>
);
/** The outline of what is about to appear. */
export const Loading = () => (
  <div role="status" aria-label="Loading" className="flex flex-col gap-3 p-4">
    <div className="loading rounded-full bg-(--line)" />
    {[90, 60, 75].map((width) => (
      <div key={width} className="h-9 rounded-lg bg-(--surface)" style={{ width: `${width}%` }} />
    ))}
  </div>
);
export const ErrorText = ({ children }: { children: ReactNode }) => (
  <p
    role="alert"
    className="m-3 flex items-start gap-2 rounded-lg border border-(--danger)/40 bg-(--danger)/8 px-3 py-2 text-(--danger)"
  >
    <span className="mt-0.5">
      <Icon name="critical" />
    </span>
    <span className="min-w-0 break-words">{children}</span>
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

/** Whether an area is too narrow for two columns. A view can be a whole window or one part of a split. */
export function useNarrow(limit: number) {
  const box = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setNarrow(element.clientWidth < limit));
    observer.observe(element);
    return () => observer.disconnect();
  }, [limit]);
  return { box, narrow };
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
  action = { label: "Change what is recorded", run: () => openPanel("record") },
  children,
}: {
  load: (sessionId: string) => Promise<T | null>;
  deps?: string;
  empty: string;
  /** What to do when the session does not have this data. */
  action?: { label: string; run: () => void };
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

  if (!session) {
    return (
      <Empty
        icon="record"
        title="Nothing recorded yet"
        action={{ label: "Set up a recording", run: () => openPanel("record") }}
      >
        No session selected. Record or audit a page first, then its results appear here.
      </Empty>
    );
  }
  if (!done) {
    return (
      <Empty
        icon="live"
        title={`Session is ${session.state}`}
        action={{ label: "Watch it live", run: () => openPanel("live") }}
      >
        Results appear when it finishes.
      </Empty>
    );
  }
  // Stale data of the same session stays visible while a new query for it runs.
  if (!result.key.startsWith(`${id}|`)) return <Loading />;
  if (result.error) return <ErrorText>{result.error}</ErrorText>;
  if (result.data === null || result.data === undefined) {
    return (
      <Empty icon="info" title="Not in this session" action={action}>
        {empty}
      </Empty>
    );
  }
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
    context.font = `11px ${getComputedStyle(canvas).fontFamily}`;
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
            <tr key={row.key} aria-selected={row.selected ?? false}>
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
  <h3 className="title m-0 px-4 pt-6 pb-2 text-[14px]">{children}</h3>
);
export const Note = ({ children }: { children: ReactNode }) => (
  <p className="m-0 max-w-[78ch] px-4 py-2 text-(--muted)">{children}</p>
);

/** A small line chart. The text equivalent is the caption, and callers keep a table beside it. */
export function LineChart({
  label,
  points,
  format,
  token = "accent",
}: {
  label: string;
  points: readonly { readonly x: number; readonly y: number }[];
  format: (value: number) => string;
  token?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const ys = points.map((p) => p.y);
  const top = Math.max(...ys, 0);
  const first = points[0]?.x ?? 0;
  const span = (points.at(-1)?.x ?? 1) - first || 1;
  const pointed = hover === null ? undefined : points[hover];
  return (
    <figure className="card m-4 p-3">
      <figcaption className="flex flex-wrap justify-between gap-x-4">
        <span className="font-semibold">{label}</span>
        <span className="text-(--muted)" aria-live="off">
          {pointed
            ? format(pointed.y)
            : `lowest ${format(Math.min(...ys))}, highest ${format(Math.max(...ys))}, last ${format(ys.at(-1) ?? 0)}. The axis starts at zero.`}
        </span>
      </figcaption>
      <Canvas
        height={110}
        label={label}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const at = first + ((e.nativeEvent.offsetX - 6) / (e.currentTarget.clientWidth - 12)) * span;
          let near = 0;
          points.forEach((p, i) => {
            if (Math.abs(p.x - at) < Math.abs((points[near]?.x ?? 0) - at)) near = i;
          });
          setHover(near);
        }}
        draw={(context, width, height, color) => {
          const at = (p: { x: number; y: number }): [number, number] => [
            6 + ((p.x - first) / span) * (width - 12),
            height - 6 - (top ? p.y / top : 0) * (height - 16),
          ];
          context.strokeStyle = color("line");
          for (const share of [0, 0.5, 1]) {
            const y = Math.round(height - 6 - share * (height - 16)) + 0.5;
            context.beginPath();
            context.moveTo(0, y);
            context.lineTo(width, y);
            context.stroke();
          }
          context.beginPath();
          for (const p of points) context.lineTo(...at(p));
          context.strokeStyle = context.fillStyle = color(token);
          context.lineWidth = 2;
          context.lineJoin = "round";
          context.stroke();
          context.lineTo(width - 6, height - 6);
          context.lineTo(6, height - 6);
          context.globalAlpha = 0.1;
          context.fill();
          context.globalAlpha = 1;
          const dots = points.length <= 40 ? points : pointed ? [pointed] : [];
          for (const p of dots) {
            context.beginPath();
            context.arc(...at(p), p === pointed ? 5 : 3, 0, Math.PI * 2);
            context.fill();
          }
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
