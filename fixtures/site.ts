// TEST FIXTURE: a controlled site with known behaviour. Never a source of product telemetry.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

export const IMAGE_DELAY_MS = 300;
export const LONG_TASK_MS = 200;
export const BLOCKING_FN = "pulseFixtureBlockingWork";

// Padded past 0.05 bits per displayed pixel, below which Chrome ignores an image for LCP.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><!-- ${"padding ".repeat(500)} --><rect width="600" height="300" fill="#4DDFC0"/></svg>`;

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>PULSE test fixture</title>
<link rel="stylesheet" href="/style.css"></head><body>
<div id="banner"></div><main><h1>PULSE TEST FIXTURE</h1>
<img src="/image.svg" width="600" height="300" alt="Delayed fixture block">
<img src="/pixel.svg" width="10" height="10">
<button id="work" type="button">Run blocking click handler</button><p id="out">idle</p></main>
<script>
function ${BLOCKING_FN}(ms) { const end = performance.now() + ms; let x = 0; while (performance.now() < end) x += Math.sqrt(x + 1); return x; }
setTimeout(() => ${BLOCKING_FN}(${LONG_TASK_MS}), 100);
setTimeout(() => { banner.style.height = "80px"; banner.textContent = "late banner"; }, 600);
work.addEventListener("click", () => { ${BLOCKING_FN}(120); out.textContent = "done"; });
console.warn("fixture password=hunter2 loaded");
// The fastest of several rounds, so that a busy computer does not look like a slow one.
let loop = Infinity;
for (let round = 0; round < 5; round++) { const t0 = performance.now(); for (let i = 0; i < 3e6; i++) Math.sqrt(i); loop = Math.min(loop, performance.now() - t0); }
console.log("fixture-env " + [document.documentElement.clientWidth, devicePixelRatio, /Mobile/.test(navigator.userAgent), navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.onLine].join(" "));
console.log("fixture-loop " + loop.toFixed(1));
console.log("fixture-visit " + (document.cookie.includes("seen=1") ? "returning" : "first"));
document.cookie = "seen=1; max-age=600";
// Bodies are consumed, otherwise Chrome never reports loadingFinished for these requests.
for (const path of ["/api/data?token=s3cret", "/redirect", "/missing", "/drop"]) fetch(path).then((r) => r.text()).catch(() => {});
// Another origin that sends no CORS header, so the browser blocks the response.
fetch("http://localhost:" + location.port + "/api/data?cors=1").catch(() => {});
</script></body></html>`;

export async function startFixture(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? "/", "http://fixture").pathname;
    const send = (status: number, type: string, body: string, headers: Record<string, string> = {}) =>
      res.writeHead(status, { "content-type": type, "cache-control": "no-store", ...headers }).end(body);
    switch (path) {
      case "/":
        return send(200, "text/html", page);
      case "/style.css":
        if (req.headers["if-none-match"] === '"v1"') return res.writeHead(304, { etag: '"v1"' }).end();
        return send(200, "text/css", "body{font-family:sans-serif}", { etag: '"v1"', "cache-control": "no-cache" });
      case "/image.svg":
        await sleep(IMAGE_DELAY_MS);
        return send(200, "image/svg+xml", svg);
      case "/pixel.svg":
        return send(200, "image/svg+xml", '<svg xmlns="http://www.w3.org/2000/svg"/>', {
          "cache-control": "max-age=600",
        });
      case "/api/data":
        await sleep(150);
        return send(200, "application/json", `{"fixture":true}`);
      case "/redirect":
        return res.writeHead(302, { location: "/api/data" }).end();
      case "/drop":
        return res.destroy();
      default:
        return send(404, "text/plain", "not found");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
