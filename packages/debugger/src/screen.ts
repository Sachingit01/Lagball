// Pictures of the open page for the interface, and the user's mouse and keyboard on their way back to it.
import type { PageFrame, PageInput } from "@lagball/contracts";
import type { Wire } from "./protocol.ts";

/** Chrome sends the next picture after the last one was confirmed, so this limits the rate. */
const FRAME_MS = 40;
const MAX_SIDE = 1_600;

export function createScreen({ send, on }: Wire, publish: (frame: PageFrame) => void) {
  let showing = false;
  let timer: NodeJS.Timeout | undefined;

  on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    if (showing) publish({ jpegBase64: data, width: metadata.deviceWidth, height: metadata.deviceHeight });
    timer = setTimeout(() => {
      // A view that ended in the meantime has nothing to confirm.
      send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    }, FRAME_MS);
  });

  return {
    async show(visible: boolean): Promise<void> {
      showing = visible;
      // Starting again also sends a first picture, which a page that stands still would not do.
      await send("Page.stopScreencast");
      if (visible) {
        await send("Page.startScreencast", { format: "jpeg", quality: 75, maxWidth: MAX_SIDE, maxHeight: MAX_SIDE });
      }
    },
    async input(event: PageInput): Promise<void> {
      if (event.type === "mouse") {
        const { action, x, y, button, buttons, clicks, modifiers } = event;
        const type = { move: "mouseMoved", down: "mousePressed", up: "mouseReleased" } as const;
        await send("Input.dispatchMouseEvent", {
          type: type[action],
          x,
          y,
          button,
          buttons,
          clickCount: clicks,
          modifiers,
        });
      } else if (event.type === "wheel") {
        const { x, y, deltaX, deltaY, modifiers } = event;
        await send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX, deltaY, modifiers });
      } else if (event.type === "key") {
        const { action, key, code, keyCode, text, modifiers } = event;
        await send("Input.dispatchKeyEvent", {
          type: action === "up" ? "keyUp" : text ? "keyDown" : "rawKeyDown",
          key,
          code,
          windowsVirtualKeyCode: keyCode,
          modifiers,
          ...(text && action === "down" ? { text } : {}),
        });
      } else {
        await send("Input.insertText", { text: event.text });
      }
    },
    end(): void {
      showing = false;
      clearTimeout(timer);
    },
  };
}
