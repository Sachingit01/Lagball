// TEST FIXTURE: pages with known defects for the rendering, memory, coverage, journey and comparison labs.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

export const FIXTURE_PASSWORD = "fixture pässword & 42";
export const VENDOR_BLOCK_MS = 150;

const document = (
  title: string,
  body: string,
  head = "",
) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>PULSE test fixture: ${title}</title>${head}
</head><body><main><h1>PULSE TEST FIXTURE: ${title}</h1>${body}</main></body></html>`;

const work =
  "function fixtureWork(ms) { const end = performance.now() + ms; while (performance.now() < end) Math.sqrt(end); }";

/** The same page twice. The improved version ships less script, does less work and shows its image sooner. */
const shop = (slow: boolean) =>
  document(
    "shop",
    `<img src="/hero.svg?delay=${slow ? 1500 : 50}" width="600" height="300" alt="Hero block">
<script src="/shop.${slow ? "aaaa1111" : "bbbb2222"}.js"></script>
${slow ? '<script src="/legacy-widget.js"></script>' : ""}`,
  );

const jank = document(
  "jank and layout shift",
  `<div id="box" style="width:50px;height:50px;background:#4DDFC0"></div>
<div id="slot"></div><p id="victim">This paragraph is pushed down.</p><button id="toggle" type="button">Toggle</button>
<script>${work}
let n = 0;
(function frame() { box.style.transform = "translateX(" + (n++ % 200) + "px)"; if (n % 30 === 0) fixtureWork(80); requestAnimationFrame(frame); })();
setTimeout(() => { slot.style.height = "120px"; }, 1000);
toggle.addEventListener("click", () => { slot.style.height = slot.style.height === "0px" ? "120px" : "0px"; });
</script>`,
);

const memory = (leaks: boolean) =>
  document(
    leaks ? "leaking page" : "stable page",
    `<button id="open" type="button">Open and close panel</button><p id="count">0</p>
<script>
class FixturePanel { constructor() { this.element = document.createElement("div"); this.data = new Array(5000).fill(0).map((_, i) => i + 0.5); } }
const kept = []; let opened = 0;
document.getElementById("open").addEventListener("click", () => {
  const panel = new FixturePanel(); document.body.append(panel.element); panel.element.remove();
  ${leaks ? "kept.push(panel);" : ""} count.textContent = String(++opened);
});
</script>`,
  );

const coverage = document(
  "coverage",
  `<div class="used"><div><div><div><span>nested</span></div></div></div></div>
<img src="/hero.svg?w=1200" srcset="/hero.svg?w=600 1x, /hero.svg?w=1200 2x" width="150" height="75" alt="Responsive block" loading="eager">
<img src="/hero.svg?w=600" width="60" height="30" alt="Oversized block">`,
  `<link rel="stylesheet" href="/coverage.css"><script src="/coverage.js" defer></script>`,
);
// Non-ASCII text on purpose: offsets are UTF-16 units, not bytes.
export const COVERAGE_JS = `const label = "größe 📏";
function fixtureUsed(flag) {
  if (flag) { return label.length; }
  return "this branch never runs in the fixture";
}
function fixtureUnused() { return "never called"; }
fixtureUsed(true);
`;
export const COVERAGE_CSS = `.used { color: #123456; }
.fixture-unused { color: red; }
@media (max-width: 10px) { .used { color: blue; } }
@font-face { font-family: "Fixture"; src: url("/missing.woff2"); font-display: swap; }
.used { font-family: "Fixture", sans-serif; }
`;

const login = document(
  "login",
  `<form id="form"><label>User name <input name="username" autocomplete="username"></label>
<label>Password <input name="password" type="password"></label><button>Sign in</button></form>
<p id="error" role="alert"></p>
<script>form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = new URLSearchParams(new FormData(form));
  // A bad habit on purpose: the password is put into a URL and the console, where PULSE must mask it.
  console.log("signing in with", body.get("password"));
  const ok = (await fetch("/api/login?x=" + encodeURIComponent(body.get("password")), { method: "POST", body })).ok;
  if (ok) location.href = "/dashboard"; else error.textContent = "Wrong password";
});</script>`,
);
const dashboard = (port: number) =>
  document(
    "dashboard",
    `<button id="load" type="button">Load report</button><p id="report" data-testid="report"></p>
<p id="vendor">vendor script did not run</p>
<a href="/popup" target="_blank">Open details</a>
<iframe id="frame" title="Fixture frame" src="/popup"></iframe>
<script>${work}
load.addEventListener("click", async () => { fixtureWork(80); await fetch("/api/report"); report.textContent = "Report ready"; });
</script><script src="http://localhost:${port}/vendor.js"></script>`,
  );

export async function startLab(): Promise<{ url: string; vendorPattern: string; close: () => Promise<void> }> {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://fixture");
    const { port } = server.address() as AddressInfo;
    const send = (type: string, body: string, headers: Record<string, string> = {}) =>
      res
        .writeHead(200, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store", ...headers })
        .end(body);
    const html = (body: string) => send("text/html", body);
    const js = (body: string) => send("text/javascript", body);
    switch (url.pathname) {
      case "/shop":
        return html(shop(url.searchParams.get("v") !== "improved"));
      case "/shop.aaaa1111.js":
        return js(`/* ${"padding ".repeat(40_000)} */ ${work} fixtureWork(250);`);
      case "/shop.bbbb2222.js":
        return js(`/* ${"padding ".repeat(4_000)} */ ${work} fixtureWork(10);`);
      case "/legacy-widget.js":
        return js(`/* ${"padding ".repeat(5_000)} */`);
      case "/hero.svg":
        await sleep(Number(url.searchParams.get("delay") ?? 0));
        return send(
          "image/svg+xml",
          `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600"><!-- ${"padding ".repeat(500)} --><rect width="1200" height="600" fill="#4DDFC0"/></svg>`,
          { "cache-control": "max-age=600" },
        );
      case "/jank":
        return html(jank);
      case "/leak":
        return html(memory(true));
      case "/stable":
        return html(memory(false));
      case "/coverage":
        return html(coverage);
      case "/coverage.js":
        return js(COVERAGE_JS);
      case "/coverage.css":
        return send("text/css", COVERAGE_CSS);
      case "/login":
        return html(login);
      case "/api/login": {
        let body = "";
        for await (const chunk of req) body += chunk;
        const ok = new URLSearchParams(body).get("password") === FIXTURE_PASSWORD;
        return res.writeHead(ok ? 204 : 401).end();
      }
      case "/dashboard":
        return html(dashboard(port));
      case "/api/report":
        await sleep(60);
        return send("application/json", "{}");
      case "/vendor.js":
        return js(
          `${work} fixtureWork(${VENDOR_BLOCK_MS}); document.getElementById("vendor").textContent = "vendor script ran";`,
        );
      case "/popup":
        return html(
          document("details", `<button type="button" onclick="this.textContent='Confirmed'">Confirm</button>`),
        );
      default:
        return res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/`,
    vendorPattern: `http://localhost:${port}/*`,
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
