import type { VitalName } from "@lagball/contracts";

/** The parts of a vital in the order in which they happen, and what shortens each. */
export const VITAL_PARTS: Partial<Record<VitalName, readonly (readonly [string, string, string])[]>> = {
  TTFB: [
    ["waitingDuration", "Redirects and waiting", "Remove redirects before the page."],
    ["cacheDuration", "Cache lookup", "Look at what the service worker does before it answers."],
    ["dnsDuration", "Finding the server", "Serve the page from fewer hosts."],
    ["connectionDuration", "Connecting", "Use a server or a CDN closer to the visitor."],
    ["requestDuration", "Server work", "Make the server answer sooner, for example from a cache."],
  ],
  FCP: [
    ["timeToFirstByte", "Server response", "Make the server answer sooner."],
    ["firstByteToFCP", "Blocked rendering", "Load fewer scripts and styles before the first content."],
  ],
  LCP: [
    ["timeToFirstByte", "Server response", "Make the server answer sooner, for example from a cache."],
    [
      "resourceLoadDelay",
      "Waiting to load",
      "Let the browser find the main image earlier: put it in the HTML or preload it.",
    ],
    ["resourceLoadDuration", "Loading", "Make the main image smaller, or serve it from closer by."],
    ["elementRenderDelay", "Waiting to show", "Remove scripts and styles that hold back rendering."],
  ],
  INP: [
    ["inputDelay", "Waiting for the page", "Split long tasks that run when the visitor acts."],
    ["processingDuration", "Event handlers", "Do less inside the event handler, and the rest after the next frame."],
    ["presentationDelay", "Drawing the result", "Change fewer elements at once, and keep the document small."],
  ],
};
