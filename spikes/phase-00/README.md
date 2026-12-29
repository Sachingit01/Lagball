# Phase 00 feasibility spike

Disposable proof code. All pages are a controlled TEST FIXTURE (`src/fixture.ts`). Nothing here is product telemetry.

## Reproduce

Needs Linux, Node 24, pnpm 11 and an installed Google Chrome stable. `pnpm install` fetches packages. The Electron binary (about 120 MB) needs `node node_modules/electron/install.js` or is fetched on first use.

    cd spikes/phase-00
    pnpm install
    pnpm test            # CPU self-time math
    pnpm typecheck
    pnpm electron-check  # SQLite driver inside real Electron
    pnpm spike           # headless; add --headed for a visible window
    pnpm overhead        # paired overhead experiment

Output goes to `artifacts/` (git-ignored): `trace.json` (loads in Chrome DevTools, Performance, Load profile), `profile.cpuprofile`, `lighthouse.json`, `network.ndjson`, `page-probe.json`, `lagball-spike.sqlite`, `summary.json`.

## Environment measured (2026-12-28)

i5-1235U (12 threads), 15 GiB, Ubuntu 26.04.1, kernel 7.0.0-48, Node 24.22.2, Google Chrome 159.0.8154.107.

## Results (one headless run, 2026-12-28T12-21-39Z)

| Item | Observed |
| --- | --- |
| Network | 8 requests (incl. 1 redirect hop), 6 responses, 6 finished, 1 failed (`ERR_EMPTY_RESPONSE`) |
| Web Vitals (all provisional) | TTFB 10.6 ms, FCP 60 ms, LCP 348 ms, CLS 0.047, INP 128 ms. INP absent before the click |
| Long tasks | 200 ms and 121 ms (injected: 200 and 120) |
| Trace | 11,760 events, 2.6 MB, no data loss, parsed by `@paulirish/trace_engine`, longest RunTask 200.6 ms |
| CPU profile | 5,453 samples. Fixture function self 186.7 ms + `performance.now` 127.2 ms = 313.9 ms vs 320 ms injected |
| Lighthouse 13.9.1 | simulated mobile, no runtime error. Performance 0.82, accessibility 1, best practices 0.96, SEO 0.91 (fixture scores) |
| Storage | session and 5 artifacts saved, database reopened, SHA-256 verified (SQLite 3.54.1) |
| Electron 45.8.2 | better-sqlite3 loads (Node 24.24.0, ABI 150) |
| Launch safety | debug pipe, no debug port, no `--no-sandbox`, no surviving processes |

The trace/CPU figures come from two separate passes, so heavy collectors never run together.

## Overhead experiment (inconclusive)

Network events plus web-vitals and observers, against bare loads. Each run: 15 paired loads, alternating order. Median `loadEventEnd` delta across five runs: +4.9, -3.4, -2.3, -5.2, +4.9 ms on a ~325 ms load. The sign flips between runs, so the overhead is below this method's noise (IQR up to about 11 ms). No overhead percentage is claimed and the 5% target is not proven. Phase 04 needs a CPU-bound fixture and more samples.
The first two runs' raw files were overwritten by the next run; the last three were kept until 2026-12-29, then the folder was removed.

## Stability

One headed run failed early (output was not captured, so the cause is unknown; it happened before artifacts were saved). After it: 14 headed and 15 headless runs passed. `summary.json` is now written before the checks, so a repeat keeps its evidence.

## Not verified

- Windows, macOS, packaged Electron app (`.deb`), Electron utility process.
- Playwright's own Chromium (161, revision 1260): not downloaded, installed Chrome used instead.
- Cache, CORS, OOPIF, workers, authenticated flows, cancel and crash handling.
- DevTools UI side-by-side comparison of the trace (parser check only).
- Drizzle (only the underlying driver was exercised).
