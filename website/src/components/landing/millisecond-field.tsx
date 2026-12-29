"use client";

import { useEffect, useRef, useState } from "react";
import { describe as inWords, type PageLoad, readPageLoad } from "@/lib/page-load";
import { createField, type FieldRenderer } from "./field-renderer";

const PLAY_MS = 1800;

/** Null without WebGL. The text and the slider work without the picture. */
function open(canvas: HTMLCanvasElement, load: PageLoad): FieldRenderer | null {
  // Drawing this without a graphics processor would keep the main thread busy, so such browsers get the text.
  const gl = canvas.getContext("webgl", {
    antialias: false,
    powerPreference: "low-power",
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;
  try {
    return createField(gl, canvas, load);
  } catch (error) {
    console.warn("The loading of the page is shown as text only:", error);
    return null;
  }
}

/**
 * Draws the loading of this very page. It plays once and then renders only when somebody moves the slider, so an
 * idle page uses no GPU time.
 */
export function MillisecondField() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<FieldRenderer | null>(null);
  const frame = useRef(0);
  const [load, setLoad] = useState<PageLoad | null>(null);
  const [at, setAt] = useState(0);

  useEffect(() => {
    let timer = 0;
    // The task after the load event: only then its own timing is complete. The browser can report the first paint
    // a little later still, so it is asked again for up to a second. Some browsers never report it.
    const attempt = (left: number) => {
      const found = readPageLoad();
      if (found && found.firstPaint === null && left > 0) timer = window.setTimeout(attempt, 100, left - 1);
      else setLoad(found);
    };
    const read = () => {
      timer = window.setTimeout(attempt, 50, 10);
    };
    if (document.readyState === "complete") read();
    else window.addEventListener("load", read, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", read);
    };
  }, []);

  useEffect(() => {
    if (!load || !canvas.current) return;
    field.current ??= open(canvas.current, load);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAt(load.total);
      return;
    }
    const begin = performance.now();
    const step = (now: number) => {
      const share = Math.min(1, Math.max(0, (now - begin) / PLAY_MS));
      setAt(Math.round(share * load.total));
      if (share < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [load]);

  useEffect(() => {
    if (!load || !canvas.current) return;
    const draw = () => {
      if (!canvas.current) return;
      const style = getComputedStyle(document.documentElement);
      const color = (name: string) => style.getPropertyValue(name).trim();
      field.current?.setColors(color("--foreground"), [
        color("--spectrum-1"),
        color("--spectrum-2"),
        color("--spectrum-3"),
      ]);
      field.current?.draw(at / load.total);
    };
    draw();
    const size = new ResizeObserver(draw);
    size.observe(canvas.current);
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, { attributeFilter: ["class"] });
    return () => {
      size.disconnect();
      theme.disconnect();
    };
  }, [load, at]);

  const text = load ? inWords(load, at) : "";
  return (
    <figure aria-label="The loading of this page">
      <div className="relative h-44 border-y md:h-56">
        <div aria-hidden="true">
          <canvas ref={canvas} className="absolute inset-0 size-full" />
        </div>
        {load && (
          <input
            type="range"
            min={0}
            max={load.total}
            value={at}
            aria-label="Moment in the loading of this page, in milliseconds"
            aria-valuetext={`${at} milliseconds. ${text}`}
            onChange={(event) => {
              cancelAnimationFrame(frame.current);
              setAt(Number(event.target.value));
            }}
            className="scrubber absolute inset-0 size-full cursor-ew-resize touch-pan-y appearance-none bg-transparent"
          />
        )}
      </div>
      <div className="ruler" aria-hidden="true" />
      <figcaption className="shell flex min-h-16 flex-wrap items-baseline gap-x-6 gap-y-1 pt-2 text-sm text-muted-foreground">
        {load ? (
          <>
            <span className="min-w-[8ch] font-mono text-base text-foreground tabular-nums">{at} ms</span>
            <span className="min-w-0 flex-1 basis-80">{text}</span>
            <span>This page, loading in your browser. Drag to look at any moment.</span>
          </>
        ) : (
          <span>This is how this page loads in your browser, one request per row.</span>
        )}
      </figcaption>
    </figure>
  );
}
