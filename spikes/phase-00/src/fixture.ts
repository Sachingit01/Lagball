// TEST FIXTURE: controlled page with known delays. Never a source of product telemetry.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

export const IMAGE_DELAY_MS = 300;
export const API_DELAY_MS = 150;
export const LONG_TASK_MS = 200;
export const CLICK_TASK_MS = 120;
export const BLOCKING_FN = "lagballFixtureBlockingWork";

// Padded past 0.05 bits per displayed pixel, below which Chrome ignores an image for LCP.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><!-- ${"padding ".repeat(500)} --><rect width="600" height="300" fill="#4DDFC0"/></svg>`;

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Lagball test fixture</title></head><body>
<div id="banner"></div><main><h1>Lagball TEST FIXTURE</h1>
<img src="/image.svg" width="600" height="300" alt="Delayed fixture block">
<button id="work" type="button">Run blocking click handler</button><p id="out">idle</p></main>
<script>
function ${BLOCKING_FN}(ms) { const end = performance.now() + ms; let x = 0; while (performance.now() < end) x += Math.sqrt(x + 1); return x; }
setTimeout(() => ${BLOCKING_FN}(${LONG_TASK_MS}), 100);
setTimeout(() => { banner.style.height = "80px"; banner.textContent = "late banner"; }, 600);
work.addEventListener("click", () => { ${BLOCKING_FN}(${CLICK_TASK_MS}); out.textContent = "done"; });
// Bodies are consumed, otherwise Chrome never reports loadingFinished for these requests.
for (const path of ["/api/data", "/redirect", "/missing", "/drop"]) fetch(path).then((r) => r.text()).catch(() => {});
</script></body></html>`;

export async function startFixture(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer(async (req, res) => {
    const send = (status: number, type: string, body: string) =>
      res.writeHead(status, { "content-type": type, "cache-control": "no-store" }).end(body);
    switch (req.url) {
      case "/":
        return send(200, "text/html", page);
      case "/image.svg":
        await sleep(IMAGE_DELAY_MS);
        return send(200, "image/svg+xml", svg);
      case "/api/data":
        await sleep(API_DELAY_MS);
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
