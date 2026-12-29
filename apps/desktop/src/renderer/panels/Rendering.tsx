import type { PageMark, RenderingView, Screenshot } from "@lagball/contracts";
import { useState } from "react";
import { call } from "../api.ts";
import { FixWithAi } from "../shell/AiFix.tsx";
import { useStore } from "../store.ts";
import { DataTable, Heading, keyed, LineChart, ms, Note, Panel, SessionData } from "../ui.tsx";
import { Bar, Stat, Stats } from "../viz.tsx";

/** The viewport with the moved boxes. All numbers are CSS pixels, so the device pixel ratio does not matter. */
function ShiftBox({
  shift,
  image,
  side,
}: {
  shift: PageMark;
  image: Screenshot | undefined;
  side: "before" | "after";
}) {
  const { width, height } = shift.viewport ?? { width: 1, height: 1 };
  return (
    <figure className="m-0 min-w-0 flex-1">
      <figcaption>
        {side === "before" ? "Before" : "After"}
        {image ? `, image at ${ms(image.atMs)}` : ", no image captured"}
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="max-h-80 w-full border border-(--line)"
        role="img"
        aria-label={`Element positions ${side} the shift`}
      >
        {image && (
          <image href={`data:image/jpeg;base64,${image.jpegBase64}`} width={image.width} height={image.height} />
        )}
        {keyed(shift.moved ?? [], (m) => m.node).map(({ key, item }) => {
          const [x, y, w, h] = item[side];
          return (
            <rect
              key={key}
              x={x}
              y={y}
              width={w}
              height={h}
              fill="var(--rendering)"
              fillOpacity="0.2"
              stroke="var(--rendering)"
              strokeWidth={width / 300}
              strokeDasharray={side === "before" ? width / 100 : undefined}
            />
          );
        })}
      </svg>
    </figure>
  );
}

function Shift({ shift, images }: { shift: PageMark; images: readonly Screenshot[] | null }) {
  const at = shift.t / 1000;
  return (
    <section aria-label="Selected layout shift" className="card m-4 p-4">
      <p className="mt-0">
        Shift at {ms(at)}, score {shift.value?.toFixed(4)}
        {shift.hadRecentInput ? ", excluded from CLS because it followed user input" : ""}. The outlined elements moved.
        They are what was pushed, not necessarily what caused it.
      </p>
      {shift.viewport ? (
        <div className="flex gap-3">
          <ShiftBox shift={shift} side="before" image={images?.findLast((i) => i.atMs < at)} />
          <ShiftBox shift={shift} side="after" image={images?.find((i) => i.atMs >= at)} />
        </div>
      ) : (
        <Note>This older recording has no element positions.</Note>
      )}
    </section>
  );
}

function View({ view, images }: { view: RenderingView; images: readonly Screenshot[] | null }) {
  const select = useStore((s) => s.select);
  const [chosen, setChosen] = useState(0);
  const shift = view.shifts[chosen];
  const refresh = view.refreshMs;
  const slowest = Math.max(0, ...view.slow.map((f) => f.durationMs));
  const busiest = Math.max(0, ...view.work.map((w) => w.totalMs));
  const focus = (startMs: number, endMs: number) => select({ range: [startMs, endMs] });
  return (
    <>
      <Stats>
        <Stat
          label="Frames drawn"
          value={view.drawn}
          hint={
            refresh === null
              ? "Refresh interval unknown"
              : `One every ${ms(refresh)} at best, about ${Math.round(1000 / refresh)} Hz (median of compositor ticks)`
          }
        />
        <Stat label="Frames dropped" value={view.dropped} tone={view.dropped ? "warning" : "good"} />
        <Stat
          label="Slow frames"
          value={refresh === null ? "unknown" : view.slow.length}
          tone={refresh === null ? undefined : view.slow.length ? "warning" : "good"}
          hint={
            refresh === null
              ? "Too few frames"
              : `Longer than ${view.slowFactor} refresh intervals (${ms(refresh * view.slowFactor)})`
          }
        />
        <Stat
          label="CLS from recorded shifts"
          value={view.cls.toFixed(4)}
          tone={view.cls <= 0.1 ? "good" : view.cls <= 0.25 ? "warning" : "danger"}
          hint={`${view.shifts.length} shift(s)`}
        />
      </Stats>
      {view.fps.length > 1 && (
        <LineChart
          label="Drawn frames per second, half-second windows with requested frames"
          points={view.fps.map((f) => ({ x: f.startMs, y: f.fps }))}
          format={(v) => v.toFixed(0)}
        />
      )}
      <Heading>Slow frames</Heading>
      <DataTable
        label="Slow frames"
        heads={["Start", "Time to the next drawn frame", "Evidence"]}
        empty={refresh === null ? "Unknown: too few frames." : "No slow frame at this threshold."}
        rows={view.slow.map((f) => ({
          key: String(f.startMs),
          cells: [
            ms(f.startMs),
            <Bar key="d" value={f.durationMs} max={slowest} token="warning">
              {ms(f.durationMs)}
            </Bar>,
            <button key="range" type="button" onClick={() => focus(f.startMs, f.startMs + f.durationMs)}>
              Select range for Timeline and Inspector
            </button>,
          ],
        }))}
      />
      <Heading>Main thread rendering work</Heading>
      <DataTable
        label="Rendering work"
        heads={["Kind", "Events", "Total", "Longest"]}
        rows={view.work.map((w) => ({
          key: w.category,
          cells: [
            w.category,
            w.count,
            <Bar key="t" value={w.totalMs} max={busiest} token="rendering">
              {ms(w.totalMs)}
            </Bar>,
            ms(w.longestMs),
          ],
        }))}
      />
      <Heading>Layout shifts</Heading>
      <DataTable
        label="Layout shifts"
        heads={["Time", "Score", "After input", "Moved elements"]}
        empty="No layout shift was reported."
        rows={keyed(view.shifts, (s) => String(s.t)).map(({ key, item }, index) => ({
          key,
          selected: index === chosen,
          cells: [
            <button
              key="pick"
              type="button"
              aria-pressed={index === chosen}
              onClick={() => {
                setChosen(index);
                focus(item.t / 1000 - 100, item.t / 1000 + 100);
              }}
            >
              {ms(item.t / 1000)}
            </button>,
            item.value?.toFixed(4) ?? "n/a",
            item.hadRecentInput ? "yes, excluded" : "no",
            item.detail || "unknown",
          ],
        }))}
      />
      {shift && <Shift shift={shift} images={images} />}
      <Note>
        {view.limitations.join(" ")} The Live panel shows requestAnimationFrame cadence, a separate estimate from inside
        the page. Fonts and images that finish loading just before a shift are leads: select the shift and look at the
        Inspector.
      </Note>
    </>
  );
}

function Shots({ images }: { images: readonly Screenshot[] }) {
  return (
    <>
      <Heading>Screenshots ({images.length}). They can show private content and are never exported by default.</Heading>
      <ul className="m-0 flex list-none gap-3 overflow-x-auto px-4 pb-4">
        {images.map((i) => (
          <li key={i.atMs}>
            <img
              className="h-36 w-auto max-w-none rounded-lg border border-(--line)"
              src={`data:image/jpeg;base64,${i.jpegBase64}`}
              alt={`Page at ${ms(i.atMs)}`}
            />
            {ms(i.atMs)} {i.label}
          </li>
        ))}
      </ul>
    </>
  );
}

export function Rendering() {
  const [slowFactor, setSlowFactor] = useState(1.5);
  return (
    <Panel
      view="rendering"
      actions={
        <>
          <FixWithAi view="rendering" />
          <label className="flex items-center gap-2 text-(--muted)">
            Slow above
            <input
              type="number"
              className="w-18"
              aria-label="Slow means longer than this many refresh intervals"
              min={1.1}
              max={20}
              step={0.1}
              value={slowFactor}
              onChange={(e) => e.target.validity.valid && setSlowFactor(e.target.valueAsNumber)}
            />
            refresh intervals
          </label>
        </>
      }
    >
      <SessionData
        empty="No screenshots and no frame data. Record with the Rendering mode, or turn screenshots on."
        deps={String(slowFactor)}
        load={async (sessionId) => {
          const [view, images] = await Promise.all([
            call("rendering.get", { sessionId, slowFactor }),
            call("screenshots.list", { sessionId }),
          ]);
          return view || images ? { view, images } : null;
        }}
      >
        {({ view, images }, sessionId) => (
          <>
            {view ? (
              <View key={sessionId} view={view} images={images} />
            ) : (
              <Note>No frame data: this session was not recorded with the Rendering mode.</Note>
            )}
            {images && images.length > 0 && <Shots images={images} />}
          </>
        )}
      </SessionData>
    </Panel>
  );
}
