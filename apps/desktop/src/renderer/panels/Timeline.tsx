import type { NetworkRequest, SliceCategory, Telemetry, TraceView } from "@lagball/contracts";
import { useRef, useState } from "react";
import { call } from "../api.ts";
import { Icon } from "../icons.tsx";
import { FixWithAi } from "../shell/AiFix.tsx";
import { useStore } from "../store.ts";
import { Canvas, ms, Panel, SessionData } from "../ui.tsx";
import { Legend } from "../viz.tsx";
import { Annotations } from "./Annotations.tsx";

const COLOR: Record<SliceCategory, string> = {
  task: "edge",
  scripting: "scripting",
  parse: "network",
  style: "rendering",
  layout: "rendering",
  paint: "paint",
  composite: "paint",
  input: "accent",
  gc: "memory",
  other: "muted",
};
const LEGEND = [
  ["Scripts", "scripting"],
  ["Style and layout", "rendering"],
  ["Paint", "paint"],
  ["Garbage collection", "memory"],
  ["Requests", "network"],
  ["Selection and matches", "accent"],
] as const;
const LANE = 18;
const DEPTHS = 8;
const NETWORK_LANES = 8;
const LABEL = 70;
const TRACKS = ["Main", "Network", "CPU"] as const;
type Track = (typeof TRACKS)[number];
const TRACK_HEIGHT: Record<Track, number> = {
  Main: DEPTHS * LANE + 8,
  Network: NETWORK_LANES * 8 + 8,
  CPU: DEPTHS * LANE,
};
const MINIMAP = 32;

interface Data {
  trace: TraceView | null;
  requests: NetworkRequest[];
  telemetry: Telemetry | null;
  chart: { startMs: number; durationMs: number; depth: number; name: string }[];
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  range: [number, number];
}

function Tracks({
  data,
  end,
  view,
  setView,
}: {
  data: Data;
  end: number;
  view: [number, number];
  setView: (v: [number, number]) => void;
}) {
  const { selection, select } = useStore();
  const [hover, setHover] = useState("");
  const boxes = useRef<Box[]>([]);
  const drag = useRef<number | null>(null);
  const width = useRef(1);
  const [from, to] = view;
  const span = to - from;
  const [shown, setShown] = useState<ReadonlySet<Track>>(new Set(TRACKS));
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const matches = (text: string) => needle !== "" && text.toLowerCase().includes(needle);
  const height = 36 + TRACKS.reduce((sum, t) => sum + (shown.has(t) ? TRACK_HEIGHT[t] : 0), 0);
  const longTasks =
    data.telemetry?.marks
      .filter((m) => m.kind === "longtask")
      .map((m) => ({ startMs: m.t / 1000, durationMs: m.durationUs / 1000 })) ?? [];
  const toggle = (track: Track) => {
    const next = new Set(shown);
    if (!next.delete(track)) next.add(track);
    setShown(next);
  };
  const matchCount = needle
    ? [
        ...(data.trace?.slices ?? []).map((s) => s.name),
        ...data.requests.map((r) => r.url),
        ...data.chart.map((c) => c.name),
      ].filter(matches).length
    : 0;

  const timeAt = (event: React.MouseEvent) => {
    const x = event.nativeEvent.offsetX - LABEL;
    return from + (Math.max(0, x) / (width.current - LABEL)) * span;
  };
  const zoom = (factor: number, center = from + span / 2) => {
    const next = Math.min(end, Math.max(1, span * factor));
    const start = Math.max(0, Math.min(end - next, center - ((center - from) / span) * next));
    setView([start, start + next]);
  };
  const pan = (fraction: number) => {
    const start = Math.max(0, Math.min(end - span, from + span * fraction));
    setView([start, start + span]);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3 pb-2">
        <input
          type="search"
          aria-label="Search the timeline"
          placeholder="Search events, URLs, functions"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {needle && <span aria-live="polite">{matchCount} match(es), highlighted</span>}
        {TRACKS.map((track) => (
          <label key={track} className="flex items-center gap-1.5">
            <input type="checkbox" checked={shown.has(track)} onChange={() => toggle(track)} /> {track}
          </label>
        ))}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {selection.range && (
            <>
              <button
                type="button"
                onClick={() =>
                  selection.range && setView([selection.range[0], Math.max(selection.range[1], selection.range[0] + 1)])
                }
              >
                Zoom to selection
              </button>
              <button type="button" onClick={() => select({ range: null, requestId: null })}>
                Clear selection
              </button>
            </>
          )}
          {(
            [
              ["back", "Pan left", () => pan(-0.25)],
              ["forward", "Pan right", () => pan(0.25)],
              ["zoomOut", "Zoom out", () => zoom(2)],
              ["zoomIn", "Zoom in", () => zoom(0.5)],
            ] as const
          ).map(([icon, label, run]) => (
            <button key={label} type="button" className="quiet px-2!" aria-label={label} title={label} onClick={run}>
              <Icon name={icon} />
            </button>
          ))}
          <button type="button" title="Show the whole recording" onClick={() => setView([0, end])}>
            Fit
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 pb-2">
        <Legend items={LEGEND} />
        <span className="mono min-w-0 truncate" aria-live="polite">
          {hover || `${ms(from)} to ${ms(to)}`}
        </span>
      </div>
      <Canvas
        height={MINIMAP}
        label="Overview of the whole recording: requests and long tasks. Click to move the visible window."
        onClick={(e) => {
          const at = (e.nativeEvent.offsetX / e.currentTarget.clientWidth) * end;
          const start = Math.max(0, Math.min(end - span, at - span / 2));
          setView([start, start + span]);
        }}
        draw={(context, w, h, color) => {
          const x = (time: number) => (time / end) * w;
          context.fillStyle = color("surface");
          context.fillRect(0, 0, w, h);
          context.fillStyle = color("network");
          for (const [i, r] of data.requests.entries()) {
            context.fillRect(x(r.startMs), 12 + (i % 7) * 2, Math.max(1, x((r.endMs ?? end) - r.startMs)), 1);
          }
          context.fillStyle = color("danger");
          // A minimum width keeps short spikes visible at any recording length.
          for (const t of longTasks) context.fillRect(x(t.startMs), 2, Math.max(2, x(t.durationMs)), 8);
          context.strokeStyle = color("accent");
          context.strokeRect(x(from) + 0.5, 0.5, Math.max(3, x(span) - 1), h - 1);
        }}
      />
      <Canvas
        height={height}
        label="Timeline of main thread, network, vitals and CPU. Use plus, minus and arrow keys. Tables in other panels give the same data."
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "+" || e.key === "=") zoom(0.5);
          else if (e.key === "-") zoom(2);
          else if (e.key === "ArrowLeft") pan(-0.1);
          else if (e.key === "ArrowRight") pan(0.1);
          else return;
          e.preventDefault();
        }}
        onWheel={(e) => zoom(e.deltaY > 0 ? 1.25 : 0.8, timeAt(e))}
        onMouseDown={(e) => {
          drag.current = timeAt(e);
        }}
        onMouseUp={(e) => {
          const start = drag.current;
          drag.current = null;
          if (start === null) return;
          const stop = timeAt(e);
          if (Math.abs(stop - start) > span / 200) {
            select({ range: [Math.min(start, stop), Math.max(start, stop)], requestId: null });
            return;
          }
          const { offsetX, offsetY } = e.nativeEvent;
          const hit = boxes.current.findLast(
            (b) => offsetX >= b.x && offsetX <= b.x + b.w && offsetY >= b.y && offsetY <= b.y + b.h,
          );
          if (hit) select({ range: hit.range, requestId: null });
        }}
        onMouseMove={(e) => {
          const { offsetX, offsetY } = e.nativeEvent;
          const hit = boxes.current.findLast(
            (b) => offsetX >= b.x && offsetX <= b.x + b.w && offsetY >= b.y && offsetY <= b.y + b.h,
          );
          setHover(hit?.text ?? "");
        }}
        draw={(context, w, h, color) => {
          width.current = w;
          boxes.current = [];
          const x = (time: number) => LABEL + ((time - from) / span) * (w - LABEL);
          const box = (
            start: number,
            duration: number,
            y: number,
            height: number,
            fill: string,
            text: string,
            label = "",
          ) => {
            if (start + duration < from || start > to) return;
            const left = Math.max(LABEL, x(start));
            const size = Math.max(1, x(start + duration) - left);
            context.fillStyle = matches(text) ? color("accent") : fill;
            // Rounding a bar that is only a few pixels wide would hide it.
            if (size > 6) {
              context.beginPath();
              context.roundRect(left, y, size - 1, height - 2, 2.5);
              context.fill();
            } else context.fillRect(left, y, size, height - 2);
            if (label && size > 40) {
              context.fillStyle = color("base");
              context.fillText(label, left + 3, y + height / 2, size - 6);
            }
            boxes.current.push({ x: left, y, w: Math.max(3, size), h: height, text, range: [start, start + duration] });
          };
          const title = (text: string, y: number) => {
            context.fillStyle = color("muted");
            context.fillText(text, 4, y);
          };

          for (let i = 0; i <= 8; i++) {
            const time = from + (span * i) / 8;
            context.fillStyle = color("line");
            context.fillRect(Math.round(x(time)), 0, 1, h);
            context.fillStyle = color("muted");
            context.fillText(ms(time), x(time) + 4, 8);
          }

          title("Vitals", 26);
          let labelEnd = 0;
          for (const vital of [...(data.telemetry?.vitals ?? [])].sort((a, b) => a.t - b.t)) {
            const at = vital.t / 1000;
            if (at < from || at > to) continue;
            box(
              at,
              span / 400,
              18,
              16,
              color("accent"),
              `${vital.name} reported at ${ms(at)}: ${vital.value.toFixed(vital.name === "CLS" ? 3 : 0)}`,
            );
            context.fillStyle = color("text");
            // Skip a label that would overprint the previous one; hovering the mark still names it.
            if (x(at) + 6 < labelEnd) continue;
            context.fillText(vital.name, x(at) + 6, 26);
            labelEnd = x(at) + 12 + context.measureText(vital.name).width;
          }

          let y = 36;
          if (shown.has("Main")) {
            title("Main", y + 8);
            for (const s of data.trace?.slices ?? []) {
              if (s.depth < DEPTHS)
                box(
                  s.startMs,
                  s.durationMs,
                  y + s.depth * LANE,
                  LANE,
                  color(COLOR[s.category]),
                  `${s.name} · ${s.category} · ${ms(s.durationMs)} at ${ms(s.startMs)}`,
                  s.name,
                );
            }
            for (const t of data.trace?.longTasks ??
              (data.telemetry?.marks ?? [])
                .filter((m) => m.kind === "longtask")
                .map((m) => ({ startMs: m.t / 1000, durationMs: m.durationUs / 1000 }))) {
              box(
                t.startMs,
                t.durationMs,
                data.trace ? y - 2 : y,
                data.trace ? 3 : LANE,
                color("danger"),
                `Long task ${ms(t.durationMs)} at ${ms(t.startMs)}`,
              );
            }
            if (!data.trace) {
              context.fillStyle = color("muted");
              context.fillText(
                "Record in trace mode to see the main thread. Long tasks from the page are shown in red.",
                LABEL,
                y + LANE * 2,
              );
            }

            y += TRACK_HEIGHT.Main;
          }
          if (shown.has("Network")) {
            title("Network", y + 4);
            data.requests.forEach((r, i) => {
              const active = r.id === selection.requestId;
              box(
                r.startMs,
                (r.endMs ?? end) - r.startMs,
                y + (i % NETWORK_LANES) * 8,
                8,
                color(active ? "accent" : "network"),
                `${r.url} · ${r.endMs === null ? "unfinished" : ms(r.endMs - r.startMs)}`,
              );
            });

            y += TRACK_HEIGHT.Network;
          }
          if (shown.has("CPU")) {
            title("CPU", y + 8);
            for (const c of data.chart) {
              if (c.depth < DEPTHS)
                box(
                  c.startMs,
                  c.durationMs,
                  y + c.depth * LANE,
                  LANE,
                  color(c.depth % 2 ? "scripting" : "warning"),
                  `${c.name} · ${ms(c.durationMs)} at ${ms(c.startMs)}`,
                  c.name,
                );
            }
            if (!data.chart.length) {
              context.fillStyle = color("muted");
              context.fillText("Record in CPU mode to see the flame chart.", LABEL, y + LANE);
            }
          }

          if (selection.range) {
            const [a, b] = selection.range;
            context.fillStyle = color("accent");
            context.globalAlpha = 0.18;
            context.fillRect(Math.max(LABEL, x(a)), 16, Math.max(2, x(b) - Math.max(LABEL, x(a))), h - 16);
            context.globalAlpha = 1;
          }
        }}
      />
      {data.trace && data.trace.skippedEvents > 0 && (
        <p className="px-3 text-(--warning)">
          {data.trace.skippedEvents} malformed or unmatched trace events were skipped.
        </p>
      )}
      {data.trace && (
        <p className="px-3 text-(--muted)">
          {data.trace.longTasks.length} long task(s) in view, {ms(data.trace.blockingMs)} beyond 50 ms (not Lighthouse
          TBT). Renderer main thread only. Workers and other processes are not shown.
        </p>
      )}
    </>
  );
}

export function Timeline() {
  const [view, setView] = useState<{ id: string; range: [number, number] } | null>(null);
  const range = view?.range;
  return (
    <Panel view="timeline" actions={<FixWithAi view="timeline" />}>
      <SessionData
        empty="Nothing to show."
        deps={range ? `${Math.round(range[0])}-${Math.round(range[1])}` : ""}
        load={async (sessionId) => {
          const own = view?.id === sessionId ? view.range : undefined;
          // Level of detail: merge slices narrower than about one pixel.
          const bounds = own ? { fromMs: own[0], toMs: own[1] } : {};
          const full = await call("trace.query", {
            sessionId,
            resolutionMs: own ? (own[1] - own[0]) / 1500 : 5,
            ...bounds,
          });
          const [requests, telemetry, cpu] = await Promise.all([
            call("network.list", { sessionId }),
            call("telemetry.get", { sessionId }),
            call("cpu.query", { sessionId, ...bounds }),
          ]);
          const { manifest } = await call("sessions.get", { id: sessionId });
          if (!manifest) return null;
          const end = Math.max(manifest.durationMs, full?.endMs ?? 0, 1);
          return { data: { trace: full, requests, telemetry, chart: cpu?.chart ?? [] }, end };
        }}
      >
        {({ data, end }, sessionId) => (
          <>
            <Tracks
              data={data}
              end={end}
              view={view?.id === sessionId ? view.range : [0, end]}
              setView={(next) => setView({ id: sessionId, range: next })}
            />
            <Annotations key={sessionId} sessionId={sessionId} />
          </>
        )}
      </SessionData>
    </Panel>
  );
}
