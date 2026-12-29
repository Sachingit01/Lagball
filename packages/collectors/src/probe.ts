// Injected into every document before its own scripts. Reports through window.__lagballEmit.
import iife from "../../../node_modules/web-vitals/dist/web-vitals.attribution.iife.js?raw";

const probe = `;(() => {
  if (window.top !== window) return;
  const emit = window.__lagballEmit;
  if (!emit) return;
  const doc = performance.timeOrigin + "-" + Math.random();
  let queue = [];
  const push = (item) => { if (queue.length < 2000) queue.push(item); else dropped++; };
  let dropped = 0;
  const flush = () => {
    if (!queue.length && !dropped) return Promise.resolve();
    const batch = { doc, items: queue, dropped };
    queue = []; dropped = 0;
    return emit(batch);
  };
  window.__lagballFlush = () => new Promise((done) => requestIdleCallback(() => flush().then(done), { timeout: 500 }));
  const short = (v) => (typeof v === "string" ? v.slice(0, 300) : v);
  const record = (m) => {
    const attribution = {};
    for (const [k, v] of Object.entries(m.attribution || {})) if (typeof v === "number" || typeof v === "string") attribution[k] = short(v);
    push({ kind: "vital", name: m.name, value: m.value, rating: m.rating, at: performance.now(), attribution });
  };
  for (const on of ["onTTFB", "onFCP", "onLCP", "onCLS", "onINP"]) webVitals[on](record, { reportAllChanges: true });
  const nodeName = (n) => (n && n.nodeName ? n.nodeName.toLowerCase() + (n.id ? "#" + n.id : "") : "?").slice(0, 120);
  const rect = (r) => [r.x, r.y, r.width, r.height];
  const unsupported = [];
  const observe = (type, map) => {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) return unsupported.push(type);
    new PerformanceObserver((list) => list.getEntries().forEach(map)).observe({ type, buffered: true });
  };
  observe("longtask", (e) => push({ kind: "longtask", at: e.startTime, duration: e.duration }));
  observe("layout-shift", (e) => push({
    kind: "layout-shift", at: e.startTime, duration: 0, value: e.value, hadRecentInput: e.hadRecentInput,
    detail: (e.sources || []).map((s) => nodeName(s.node)).join(", "),
    moved: (e.sources || []).slice(0, 5).map((s) => ({ node: nodeName(s.node), before: rect(s.previousRect), after: rect(s.currentRect) })),
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
  }));
  observe("navigation", (e) => {
    const done = () => {
      if (!e.loadEventEnd) return setTimeout(done, 50);
      push({ kind: "dom-content-loaded", at: e.domContentLoadedEventEnd, duration: 0 });
      push({ kind: "load", at: e.loadEventEnd, duration: 0 });
    };
    push({ kind: "navigation", at: 0, duration: e.responseEnd, detail: e.type });
    done();
  });
  if (unsupported.length) push({ kind: "unsupported", types: unsupported });
  let frames = 0, last = performance.now(), since = last;
  const tick = (now) => {
    frames++;
    if (now - since >= 500) {
      if (document.visibilityState === "visible") push({ kind: "cadence", at: now, fps: (frames * 1000) / (now - since) });
      frames = 0; since = now;
    }
    requestAnimationFrame(tick);
  };
  if (CADENCE) requestAnimationFrame(tick);
  addEventListener("pagehide", flush);
  setInterval(flush, 250);
})();`;

/** cadence adds a per-frame callback, so heavy capture modes leave it off. */
export const probeScript = (cadence: boolean) => `${iife}\n${probe.replace("if (CADENCE)", `if (${cadence})`)}`;
