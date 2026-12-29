// The open page as Chrome draws it, inside Lagball. Mouse and keyboard go to the real page.
import type { DebugState, PageFrame, PageInput } from "@lagball/contracts";
import { type KeyboardEvent, type MouseEvent, useEffect, useRef, useState } from "react";
import { call } from "../api.ts";
import { attempt, openTool } from "../debug.ts";
import { onFrame } from "../frame.ts";
import { Icon } from "../icons.tsx";
import { Loading } from "../ui.tsx";

/** Shortcuts of Lagball itself stay with Lagball. */
const OWN = new Set(["k", "e", "b", "i", "j"]);
const BUTTONS = ["left", "middle", "right"] as const;

const modifiersOf = (e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) =>
  (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);

const send = (input: PageInput) => {
  // An input that a closing or navigating page no longer takes needs no message.
  call("debug.input", input).catch(() => {});
};

function Paused({ reason }: { reason: string }) {
  return (
    <div className="absolute inset-x-0 top-3 z-10 flex justify-center">
      <div
        role="status"
        className="toast flex items-center gap-3 rounded-full border border-(--warning)/60 bg-(--surface) py-1.5 pr-1.5 pl-4 shadow-(--float)"
      >
        <span className="text-(--warning)">Paused: {reason}</span>
        <button type="button" className="rounded-full!" onClick={() => openTool("sources")}>
          Show the code
        </button>
        <button
          type="button"
          className="primary rounded-full!"
          onClick={() => void attempt(call("debugger.control", { action: "resume" }))}
        >
          <Icon name="play" size={13} />
          Continue
        </button>
      </div>
    </div>
  );
}

export function PageView({ state, onScale }: { state: DebugState; onScale: (scale: number) => void }) {
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [page, setPage] = useState<{ width: number; height: number } | null>(null);
  const pending = useRef<PageInput | null>(null);

  useEffect(() => {
    void attempt(call("debug.show", { on: true }));
    return () => {
      // The browser may be the reason why this view goes away.
      call("debug.show", { on: false }).catch(() => {});
    };
  }, []);

  useEffect(() => {
    const element = area.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setRoom({ width: element.clientWidth - 32, height: element.clientHeight - 32 }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let busy = false;
    let next: PageFrame | null = null;
    async function draw(frame: PageFrame): Promise<void> {
      busy = true;
      try {
        const picture = await createImageBitmap(new Blob([Uint8Array.fromBase64(frame.jpegBase64)]));
        const target = canvas.current;
        if (target) {
          target.width = picture.width;
          target.height = picture.height;
          target.getContext("2d")?.drawImage(picture, 0, 0);
          setPage((last) =>
            last?.width === frame.width && last.height === frame.height
              ? last
              : { width: frame.width, height: frame.height },
          );
        }
        picture.close();
      } finally {
        busy = false;
      }
      // Pictures that arrived in the meantime are skipped, except for the newest.
      if (next) {
        const newest = next;
        next = null;
        void attempt(draw(newest));
      }
    }
    return onFrame((frame) => {
      if (busy) next = frame;
      else void attempt(draw(frame));
    });
  }, []);

  const scale = page ? Math.max(0.05, Math.min(1, room.width / page.width, room.height / page.height)) : 1;
  useEffect(() => onScale(scale), [scale, onScale]);

  const at = (e: MouseEvent) => ({
    x: e.nativeEvent.offsetX / scale,
    y: e.nativeEvent.offsetY / scale,
    modifiers: modifiersOf(e),
  });
  /** The position that waits for the next frame, so that a button never arrives before the move to it. */
  const flush = () => {
    if (pending.current) send(pending.current);
    pending.current = null;
  };
  const press = (e: MouseEvent, action: "down" | "up") => {
    flush();
    send({
      type: "mouse",
      action,
      ...at(e),
      button: BUTTONS[e.button] ?? "none",
      buttons: e.buttons,
      clicks: Math.min(3, Math.max(1, e.detail)),
    });
  };
  /** At most one position per drawn frame. */
  const hover = (e: MouseEvent) => {
    const waiting = pending.current !== null;
    pending.current = { type: "mouse", action: "move", ...at(e), button: "none", buttons: e.buttons, clicks: 0 };
    if (waiting) return;
    requestAnimationFrame(flush);
  };
  const onKey = (e: KeyboardEvent, action: "down" | "up") => {
    const shortcut = e.ctrlKey || e.metaKey;
    // F6 leaves the page, as it does in a browser. A pasted text arrives as its own event.
    if (e.key === "F6" || (shortcut && (OWN.has(e.key.toLowerCase()) || e.key.toLowerCase() === "v"))) return;
    e.preventDefault();
    e.stopPropagation();
    const text = shortcut || e.altKey ? "" : e.key === "Enter" ? "\r" : e.key.length === 1 ? e.key : "";
    send({ type: "key", action, key: e.key, code: e.code, keyCode: e.keyCode, text, modifiers: modifiersOf(e) });
  };

  return (
    <div
      ref={area}
      className="relative grid h-full min-h-0 place-items-center overflow-hidden bg-(--sunken) grid-lines"
    >
      {state.paused && <Paused reason={state.paused.reason} />}
      {!page && (
        <div className="absolute inset-0">
          <Loading />
        </div>
      )}
      <div
        // The page is an interface of its own, so its keys are passed on instead of being read by Lagball.
        role="application"
        aria-label="Page"
        aria-roledescription="web page"
        aria-description="Keys go to the page. Press F6 to leave it."
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the page inside takes keys and clicks
        tabIndex={0}
        className={`overflow-hidden bg-white shadow-(--float) ${page ? "" : "invisible"} ${
          page && page.width < 900 ? "rounded-2xl" : "rounded-lg"
        } ${state.picking ? "cursor-crosshair outline-2! outline-(--accent)!" : ""} ${state.paused ? "opacity-50" : ""}`}
        style={page ? { width: page.width * scale, height: page.height * scale } : undefined}
        onMouseDown={(e) => press(e, "down")}
        onMouseUp={(e) => press(e, "up")}
        onMouseMove={hover}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={(e) => send({ type: "wheel", ...at(e), deltaX: e.deltaX, deltaY: e.deltaY })}
        onKeyDown={(e) => {
          if (e.key === "F6")
            area.current?.closest("section")?.querySelector<HTMLElement>("header button, input")?.focus();
          onKey(e, "down");
        }}
        onKeyUp={(e) => onKey(e, "up")}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text/plain");
          if (text) send({ type: "text", text });
        }}
      >
        <canvas ref={canvas} className="pointer-events-none size-full" />
      </div>
    </div>
  );
}
