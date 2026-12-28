# ADR 0001: Stack and feasibility findings

Status: accepted (owner approved Phase 00). Date: 2026-12-28. Evidence: `spikes/phase-00/README.md`.

## Decision

| Concern | Choice |
| --- | --- |
| Runtime | Node 24 LTS, pnpm 11 |
| Desktop | Electron 45.8.2 (bundles Node 24.24.0) |
| Browser | Installed Google Chrome stable (159) through Playwright 1.66.1 `channel: "chrome"`, sandbox on |
| Audits | Lighthouse 13.9.1 driven by puppeteer-core 26.3.0 over a pipe, in its own browser |
| Vitals | web-vitals 6.2.3 attribution build, injected before navigation |
| Storage | better-sqlite3 13.2.0 (ships N-API prebuilds; no compiler needed). Drizzle 0.45.4 to be validated in Phase 01 |
| Language | TypeScript 7.1.2 |

## Findings that constrain later phases

1. Playwright launches Chromium with the sandbox off unless `chromiumSandbox: true` is set.
2. A trace started on the browser-level CDP session has no frame tree and the DevTools trace engine rejects it. Start it on the page session. This affects the Phase 06 plan ("browser-level CDP Tracing"); multi-target tracing needs its own check.
3. Chrome sends no `Network.loadingFinished` for fetches whose body the page never reads. Unfinished requests must be a normal state.
4. CDP `responseReceived` can carry a later timestamp than `loadingFinished` for the same request. Do not assume ordering.
5. LCP ignores low-entropy images (the first fixture image was skipped).
6. web-vitals reports INP from an idle callback, more than 300 ms after the click here. Stopping a recording must wait or flush, or mark INP missing.
7. CDP `Performance.getMetrics` Timestamp matched Node `process.hrtime` within about 0.1 ms (read uncertainty about 1 ms) on this Linux host. Page time is relative to `timeOrigin` (wall clock) and still needs an anchor. Other OSes unverified.
8. `Profiler` self time excludes native callees such as `performance.now`; show inclusive time too.
9. `node:sqlite` was rejected for now: stable Drizzle 0.45.4 has no `node-sqlite` driver.

## Alternatives considered

- Playwright's bundled Chromium: exact version pinning, but needs a download and, on this Ubuntu (AppArmor restricts unprivileged user namespaces), its sandbox is untested. Decide in Phase 03.
- chrome-launcher for Lighthouse: opens a loopback debug port. The puppeteer pipe avoids it.

## Outstanding risks

- System Chrome auto-updates, so the browser version can drift between baselines. Record it per session; consider Chrome for Testing in Phase 03.
- TypeScript 7 compatibility with Vite, Forge and other tooling is unverified. Fall back to 5.x if needed.
- Electron window started here with `sandbox: true`, but its `chrome-sandbox` helper is not setuid and the packaged `.deb` sandbox setup is unverified.
- No C/C++ compiler on this machine: any future native dependency needs prebuilds or a toolchain install (owner approval).
- Electron packaging with native modules (ASAR unpack) is unverified.
