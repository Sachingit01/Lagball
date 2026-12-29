// A guided tour: it opens each part of the app, lights it up and says what it does. Nothing is recorded or changed.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { Icon, type IconName } from "../icons.tsx";
import { openPanel, type PanelId, useShell } from "../workspace.tsx";
import { TourVisual, type VisualKind } from "./TourVisual.tsx";

interface Step {
  readonly title: string;
  readonly text: string;
  /** What is lit up. Without it the card is in the middle. */
  readonly target?: string;
  /** View to show behind the card. */
  readonly view?: PanelId;
  /** Without it the step shows how the three stages of the work follow each other. */
  readonly visual?: VisualKind;
}

const tour = (name: string) => `[data-tour="${name}"]`;
const group = (name: string) => `nav [role="group"][aria-label="${name}"]`;

const STEPS: readonly Step[] = [
  {
    title: "What Lagball does",
    text: "It opens your page in its own Chrome, measures what happens and tells you what to improve. Everything stays on this computer.",
    view: "overview",
  },
  {
    title: "Choose the page",
    visual: "address",
    text: "The address of your site, and what a recording of it collects. The sliders button sets device and network.",
    target: tour("target"),
  },
  {
    title: "Record",
    visual: "record",
    text: "Use the page while Lagball measures speed, requests and layout jumps. Press Stop to see the results.",
    target: tour("record"),
  },
  {
    title: "Audit",
    visual: "audit",
    text: "Lighthouse and axe score speed, accessibility and best practices, without you doing anything.",
    target: tour("audit"),
  },
  {
    title: "Inspect",
    visual: "inspect",
    text: "Opens the page inside Lagball, with its elements, console, requests, code and storage beside it.",
    target: tour("inspect"),
  },
  {
    title: "Overview",
    visual: "overview",
    text: "The result at a glance: how fast the page felt, what to fix first and what was loaded.",
    target: 'nav button[aria-current="page"]',
    view: "overview",
  },
  {
    title: "Measure",
    visual: "measure",
    text: "Your sites, the settings of the next recording and everything recorded so far.",
    target: group("Measure"),
    view: "projects",
  },
  {
    title: "Diagnose",
    visual: "diagnose",
    text: "Why it is slow: problems with their evidence, every request, the timeline, processor time and audit results.",
    target: group("Diagnose"),
    view: "findings",
  },
  {
    title: "Deep dive",
    visual: "deep",
    text: "Frames, memory, unused code, images and fonts.",
    target: group("Deep dive"),
    view: "resources",
  },
  {
    title: "Verify",
    visual: "verify",
    text: "Check that a change helped: repeat steps, run experiments, compare, set limits and share a report.",
    target: group("Verify"),
    view: "compare",
  },
  {
    title: "Find anything",
    visual: "search",
    text: "Ctrl+K searches every view and action. You can replay this tour from there too.",
    target: tour("search"),
    view: "overview",
  },
];

const STEP_MS = 6000;
const CARD_WIDTH = 360;
const GAP = 14;

export const useTour = create<{ step: number | null }>(() => ({ step: null }));
let before: PanelId = "overview";
export function startTour(): void {
  before = useShell.getState().current;
  useTour.setState({ step: 0 });
}
function endTour(): void {
  useTour.setState({ step: null });
  openPanel(before);
}

const STAGES: readonly (readonly [IconName, string])[] = [
  ["browser", "Opens the page"],
  ["live", "Measures it"],
  ["findings", "Says what to fix"],
];

/** The three things that happen, lighting up one after the other. */
function Flow() {
  return (
    <ol aria-label="How it works" className="tour-flow m-0 mt-3 flex list-none items-start p-0">
      {STAGES.map(([icon, label]) => (
        <li key={label} className="relative flex flex-1 flex-col items-center gap-2 text-center text-[12px]">
          <span className="grid size-11 place-items-center rounded-xl border border-(--line) bg-(--base)">
            <Icon name={icon} size={20} />
          </span>
          {label}
        </li>
      ))}
    </ol>
  );
}

interface Box {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

/** Beside a tall target, otherwise below or above it, and always inside the window. */
function place(target: Box | null, height: number): { top: number; left: number } {
  const { innerWidth, innerHeight } = window;
  const within = (value: number, size: number, room: number) => Math.max(GAP, Math.min(value, room - size - GAP));
  if (!target) return { top: (innerHeight - height) / 2, left: (innerWidth - CARD_WIDTH) / 2 };
  const right = target.left + target.width + GAP;
  if (target.left < innerWidth / 4 && target.width < innerWidth / 4 && target.top > 60) {
    return { top: within(target.top, height, innerHeight), left: right };
  }
  const below = target.top + target.height + GAP;
  const top = below + height < innerHeight ? below : target.top - height - GAP;
  return { top: within(top, height, innerHeight), left: within(target.left, CARD_WIDTH, innerWidth) };
}

function Card({ index }: { index: number }) {
  const step = STEPS[index] as Step;
  const last = index === STEPS.length - 1;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [playing, setPlaying] = useState(!still);
  const [box, setBox] = useState<Box | null>(null);
  const [height, setHeight] = useState(220);
  const card = useRef<HTMLDivElement>(null);
  const go = useCallback((to: number) => {
    if (to >= STEPS.length) endTour();
    else useTour.setState({ step: Math.max(0, to) });
  }, []);

  useEffect(() => {
    if (step.view) openPanel(step.view);
    const measure = () => {
      const found = step.target ? document.querySelector(step.target)?.getBoundingClientRect() : undefined;
      setBox(found ? { top: found.top, left: found.left, width: found.width, height: found.height } : null);
    };
    // After the view that was asked for has been laid out.
    const frame = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
    };
  }, [step]);

  useLayoutEffect(() => setHeight(card.current?.offsetHeight ?? 220));

  // The last step waits for the user.
  useEffect(() => {
    if (!playing || last) return;
    const timer = window.setTimeout(() => go(index + 1), STEP_MS);
    return () => window.clearTimeout(timer);
  }, [playing, last, index, go]);

  return (
    <>
      <div
        aria-hidden="true"
        className="tour-light"
        style={box ?? { top: "50%", left: "50%", width: 0, height: 0 }}
        data-empty={!box}
      />
      <div
        ref={card}
        className="tour-card card fixed flex flex-col gap-3 p-4"
        style={{ width: CARD_WIDTH, ...place(box, height) }}
      >
        <div aria-live={playing ? "off" : "polite"} key={index} className="tour-text">
          <h2 id="tour-title" className="title m-0 text-[17px]">
            {step.title}
          </h2>
          <p className="m-0 mt-1 text-(--muted)">{step.text}</p>
          {step.visual ? <TourVisual kind={step.visual} /> : <Flow />}
        </div>
        <div aria-hidden="true" className="h-[3px] overflow-hidden rounded-full bg-(--line)">
          <div
            className="h-full bg-(image:--spectrum) transition-[width] duration-300"
            style={{ width: `${((index + 1) / STEPS.length) * 100}%` }}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="mr-auto text-[12px] text-(--muted)">
            {index + 1} of {STEPS.length}
          </span>
          {!last && (
            <button
              type="button"
              className="quiet px-2!"
              aria-label={playing ? "Pause the tour" : "Play the tour"}
              title={playing ? "Pause" : "Play"}
              onClick={() => setPlaying(!playing)}
            >
              <Icon name={playing ? "pause" : "play"} size={14} />
            </button>
          )}
          <button type="button" disabled={index === 0} onClick={() => go(index - 1)}>
            Back
          </button>
          <button type="button" className="primary" onClick={() => go(index + 1)}>
            {last ? "Finish" : "Next"}
          </button>
        </div>
        <button
          type="button"
          className="quiet absolute! top-2 right-2 px-1.5!"
          aria-label="Close the tour"
          onClick={endTour}
        >
          <Icon name="close" size={14} />
        </button>
      </div>
    </>
  );
}

/** A modal dialog, so that the keyboard stays in the tour and Escape ends it. */
export function Tour() {
  const step = useTour((s) => s.step);
  const open = useCallback((dialog: HTMLDialogElement | null) => {
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  if (step === null) return null;
  return (
    <dialog
      ref={open}
      className="tour"
      aria-labelledby="tour-title"
      onClose={endTour}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") useTour.setState({ step: Math.min(STEPS.length - 1, step + 1) });
        if (e.key === "ArrowLeft") useTour.setState({ step: Math.max(0, step - 1) });
      }}
    >
      <Card index={step} />
    </dialog>
  );
}
