import { type MetricName, type Telemetry, VITAL_NAMES, type Vital } from "@lagball/contracts";
import { useEffect, useRef, useState } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { call } from "../api.ts";
import { Icon } from "../icons.tsx";
import { useLive } from "../live.ts";
import { FixWithAi } from "../shell/AiFix.tsx";
import { useActiveSession, useStore } from "../store.ts";
import { Empty, keyed, ms, Panel, SessionData } from "../ui.tsx";
import { Card } from "../viz.tsx";
import { openPanel } from "../workspace.tsx";
import { VitalCards, VitalParts, vitalText } from "./Vitals.tsx";

const CHARTS: readonly { name: MetricName; title: string; scale: number; unit: string; token: string }[] = [
  { name: "js-heap-used", title: "JS heap used", scale: 1 / 1024 ** 2, unit: "MB", token: "--memory" },
  {
    name: "task-occupancy",
    title: "Main thread task occupancy (estimate)",
    scale: 100,
    unit: "%",
    token: "--scripting",
  },
  { name: "raf-cadence", title: "rAF cadence (not presented FPS)", scale: 1, unit: "/s", token: "--paint" },
  { name: "dom-nodes", title: "DOM nodes", scale: 1, unit: "", token: "--network" },
];
function Chart({ chart, points }: { chart: (typeof CHARTS)[number]; points: [number[], number[]] }) {
  const host = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const css = getComputedStyle(document.body);
    // Read at every drawing, because the theme can change while the chart is open.
    const color =
      (token: string, alpha = "") =>
      () =>
        `${css.getPropertyValue(token).trim()}${alpha}`;
    const axis = {
      stroke: color("--muted"),
      grid: { stroke: color("--line"), width: 1 },
      ticks: { stroke: color("--line"), width: 1 },
      size: 44,
      font: `11px ${css.fontFamily}`,
    };
    plot.current = new uPlot(
      {
        width: element.clientWidth || 300,
        height: 110,
        legend: { show: false },
        scales: { x: { time: false } },
        axes: [{ ...axis, size: 24 }, axis],
        series: [
          {},
          {
            stroke: color(chart.token),
            width: 2,
            fill: color(chart.token, "1a"),
            points: { show: false },
          },
        ],
      },
      [[], []],
      element,
    );
    const observer = new ResizeObserver(() => plot.current?.setSize({ width: element.clientWidth, height: 110 }));
    observer.observe(element);
    return () => {
      observer.disconnect();
      plot.current?.destroy();
    };
  }, [chart]);
  useEffect(() => plot.current?.setData(points));
  const theme = useStore((s) => s.theme);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the theme is applied to the page after this effect
  useEffect(() => {
    const frame = requestAnimationFrame(() => plot.current?.redraw());
    return () => cancelAnimationFrame(frame);
  }, [theme]);
  const latest = points[1].at(-1);
  return (
    <figure className="card m-0 p-3">
      <figcaption className="flex justify-between gap-3">
        <span className="text-(--muted)">{chart.title}</span>
        <span className="figure text-[15px] whitespace-nowrap">
          {latest === undefined ? "no data" : `${latest.toFixed(chart.unit ? 1 : 0)} ${chart.unit}`}
        </span>
      </figcaption>
      <div ref={host} />
    </figure>
  );
}

/** `vitals` are cards for the running recording. A saved one shows them on Overview. */
function Readings({ vitals, samples }: { vitals?: ReadonlyMap<string, Vital>; samples: Telemetry["samples"] }) {
  return (
    <>
      {vitals && (
        <div className="p-4 pb-2.5">
          <VitalCards vitals={vitals} />
        </div>
      )}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-2.5 px-4 pt-3">
        {CHARTS.map((chart) => {
          const own = samples.filter((s) => s.name === chart.name);
          return (
            <Chart
              key={chart.name}
              chart={chart}
              points={[own.map((s) => s.t / 1e6), own.map((s) => s.value * chart.scale)]}
            />
          );
        })}
      </div>
    </>
  );
}

function Events({ marks, console: entries }: Pick<Telemetry, "marks" | "console">) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(340px,1fr))] items-start gap-2.5 p-4">
      <Card title="Timeline markers" className="max-h-96 overflow-auto">
        <table>
          <thead>
            <tr>
              <th>At</th>
              <th>Event</th>
              <th>Duration</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {keyed(marks.slice(-100), (m) => `${m.kind}${m.t}`).map(({ key, item: m }) => (
              <tr key={key}>
                <td className="mono">{ms(m.t / 1000)}</td>
                <td>{m.kind}</td>
                <td className="mono">{m.durationUs ? ms(m.durationUs / 1000) : ""}</td>
                <td>
                  {m.kind === "layout-shift"
                    ? `${m.value?.toFixed(3)}${m.hadRecentInput ? " (after input, excluded from CLS)" : ""} ${m.detail ?? ""}`
                    : (m.detail ?? "")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="Console and errors" className="max-h-96 overflow-auto">
        {entries.length === 0 ? (
          <Empty>No console output.</Empty>
        ) : (
          <ul className="mono m-0 list-none p-0">
            {keyed(entries.slice(-100), (c) => `${c.t}${c.text}`).map(({ key, item: c }) => (
              <li
                key={key}
                className={`break-words ${c.level === "error" || c.level === "exception" ? "text-(--danger)" : ""}`}
              >
                {ms(c.t / 1000)} [{c.level}] {c.text}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Attribution({ vitals }: { vitals: ReadonlyMap<string, Vital> }) {
  const shown = VITAL_NAMES.flatMap((name) => vitals.get(name) ?? []).filter((v) => v.name !== "FCP");
  return (
    <div className="p-4 pb-0">
      {shown.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(340px,1fr))] gap-2.5">
          {shown.map((vital) => (
            <Card key={vital.name} title={`Where ${vital.name} comes from`} hint={vitalText(vital.name, vital.value)}>
              <VitalParts vital={vital} />
            </Card>
          ))}
        </div>
      )}
      <p className="mb-0 text-(--muted)">
        One lab run, and values can still change while the page is open. The limits are meant for the 75th percentile of
        real users. Only the top frame is observed.
      </p>
    </div>
  );
}

export function Live() {
  const active = useActiveSession();
  const [paused, setPaused] = useState(false);
  const live = useLive(paused);
  const recording = active?.kind === "recording" && live.sessionId === active.id;
  return (
    <Panel
      view="live"
      title={recording ? "Live monitor (recording)" : "Live monitor"}
      actions={
        recording ? (
          <>
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="recording size-2 rounded-full bg-(--danger)" />
              {(live.elapsedMs / 1000).toFixed(1)} s, {live.requests} requests, {live.failedRequests} failed
              {live.dropped ? `, ${live.dropped} dropped` : ""}
            </span>
            <button type="button" aria-pressed={paused} onClick={() => setPaused(!paused)}>
              <Icon name={paused ? "play" : "pause"} size={14} />
              {paused ? "Resume display" : "Pause display"}
            </button>
          </>
        ) : (
          <>
            <FixWithAi view="live" />
            <button type="button" onClick={() => openPanel("overview")}>
              See what was found
              <Icon name="arrow" size={13} />
            </button>
          </>
        )
      }
    >
      {recording ? (
        <>
          <Readings vitals={live.vitals} samples={live.samples} />
          <Attribution vitals={live.vitals} />
          <Events marks={live.marks} console={live.console} />
        </>
      ) : (
        <SessionData
          empty="This session has no telemetry (audits do not record it)."
          load={(sessionId) => call("telemetry.get", { sessionId })}
        >
          {(data) => {
            const vitals = new Map(data.vitals.map((v) => [v.name, v]));
            return (
              <>
                <p className="m-0 px-4 pt-3 text-(--muted)">
                  Saved recording. Clock uncertainty ±{ms(data.clockUncertaintyUs / 1000)}.
                  {data.dropped > 0 && ` ${data.dropped} items dropped.`}
                  {data.unsupported.length > 0 && ` Unsupported observers: ${data.unsupported.join(", ")}.`}
                </p>
                <Readings samples={data.samples} />
                <Attribution vitals={vitals} />
                <Events marks={data.marks} console={data.console} />
              </>
            );
          }}
        </SessionData>
      )}
    </Panel>
  );
}
