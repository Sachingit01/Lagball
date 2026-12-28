import { type MetricName, type Telemetry, VITAL_NAMES, type Vital } from "@pulse/contracts";
import { useEffect, useRef, useState } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { call } from "../api.ts";
import { useLive } from "../live.ts";
import { useActiveSession } from "../store.ts";
import { Empty, keyed, ms, Panel, SessionData } from "../ui.tsx";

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
// web.dev field guidance, shown as reference only for lab values.
const GUIDE: Record<string, string> = {
  TTFB: "≤ 800 ms",
  FCP: "≤ 1.8 s",
  LCP: "≤ 2.5 s",
  CLS: "≤ 0.10",
  INP: "≤ 200 ms",
};
const RATING = { good: "text-(--good)", "needs-improvement": "text-(--warning)", poor: "text-(--danger)" };

function Chart({ chart, points }: { chart: (typeof CHARTS)[number]; points: [number[], number[]] }) {
  const host = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const css = getComputedStyle(document.documentElement);
    const axis = {
      stroke: css.getPropertyValue("--muted"),
      grid: { stroke: css.getPropertyValue("--line"), width: 1 },
      size: 44,
    };
    plot.current = new uPlot(
      {
        width: element.clientWidth || 300,
        height: 110,
        legend: { show: false },
        scales: { x: { time: false } },
        axes: [{ ...axis, size: 24 }, axis],
        series: [{}, { stroke: css.getPropertyValue(chart.token), width: 1.5, points: { show: false } }],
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
  const latest = points[1].at(-1);
  return (
    <figure className="m-0 rounded border border-(--line) p-2">
      <figcaption className="flex justify-between">
        <span>{chart.title}</span>
        <span className="mono">
          {latest === undefined ? "no data" : `${latest.toFixed(chart.unit ? 1 : 0)} ${chart.unit}`}
        </span>
      </figcaption>
      <div ref={host} />
    </figure>
  );
}

function Readings({ vitals, samples }: { vitals: ReadonlyMap<string, Vital>; samples: Telemetry["samples"] }) {
  return (
    <>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-3" aria-label="Web Vitals">
        {VITAL_NAMES.map((name) => {
          const vital = vitals.get(name);
          return (
            <li key={name} className="min-w-[130px] rounded border border-(--line) px-3 py-2">
              <div className="text-(--muted)">
                {name} <span className="text-[11px]">{GUIDE[name]}</span>
              </div>
              {vital ? (
                <>
                  <div className={`mono text-lg ${RATING[vital.rating]}`}>
                    {name === "CLS" ? vital.value.toFixed(3) : ms(vital.value)}
                  </div>
                  <div className="text-[11px] text-(--muted)">{vital.rating}, lab, provisional</div>
                </>
              ) : (
                <div className="mono text-lg text-(--muted)">{name === "INP" ? "no interaction" : "not observed"}</div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-2 px-3">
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
    <div className="grid grid-cols-2 gap-2 p-3">
      <div>
        <h3 className="m-0 text-[13px]">Timeline markers</h3>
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
      </div>
      <div>
        <h3 className="m-0 text-[13px]">Console and errors</h3>
        {entries.length === 0 ? (
          <Empty>No console output.</Empty>
        ) : (
          <ul className="mono m-0 list-none p-0">
            {keyed(entries.slice(-100), (c) => `${c.t}${c.text}`).map(({ key, item: c }) => (
              <li key={key} className={c.level === "error" || c.level === "exception" ? "text-(--danger)" : ""}>
                {ms(c.t / 1000)} [{c.level}] {c.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Attribution({ vitals }: { vitals: ReadonlyMap<string, Vital> }) {
  return (
    <div className="px-3">
      {(["LCP", "INP", "CLS"] as const).map((name) => {
        const vital = vitals.get(name);
        return (
          vital && (
            <details key={name}>
              <summary>{name} attribution</summary>
              <dl className="mono grid grid-cols-[max-content_1fr] gap-x-4">
                {Object.entries(vital.attribution).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt>{k}</dt>
                    <dd className="m-0 break-all">{typeof v === "number" ? v.toFixed(3) : v}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )
        );
      })}
      <p className="text-(--muted)">
        One lab run. Field thresholds apply to the 75th percentile of real users. Only the top frame is observed.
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
      title={recording ? "Live monitor (recording)" : "Live monitor"}
      actions={
        recording && (
          <>
            <span className="mono">
              {(live.elapsedMs / 1000).toFixed(1)} s · {live.requests} requests · {live.failedRequests} failed
              {live.dropped ? ` · ${live.dropped} dropped` : ""}
            </span>
            <button type="button" aria-pressed={paused} onClick={() => setPaused(!paused)}>
              {paused ? "Resume display" : "Pause display"}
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
                <p className="m-0 px-3 pt-2 text-(--muted)">
                  Saved recording. Clock uncertainty ±{ms(data.clockUncertaintyUs / 1000)}.
                  {data.dropped > 0 && ` ${data.dropped} items dropped.`}
                  {data.unsupported.length > 0 && ` Unsupported observers: ${data.unsupported.join(", ")}.`}
                </p>
                <Readings vitals={vitals} samples={data.samples} />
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
