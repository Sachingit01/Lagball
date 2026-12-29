# Lagball progress

## Phase 00: Technical feasibility

Status: APPROVED by owner (2026-12-28). Owner also asked to run Phases 01 to 07 without stopping between them.

- Scope and acceptance: all Phase 00 acceptance items observed on Linux with Google Chrome 159. No application UI built.
- Changed files: `spikes/phase-00/`, `docs/adr/0001-stack-and-feasibility.md`, `PROGRESS.md`.
- Decisions and deviations: installed Chrome instead of a downloaded Playwright Chromium; trace started on the page session. See ADR 0001.
- Real data evidence and commands: `spikes/phase-00/README.md`. `pnpm test` 2/2, `pnpm typecheck` clean, `pnpm electron-check` and `pnpm spike` exit 0.
- Limitations: overhead experiment inconclusive; one unexplained early headed-run failure; see "Not verified" in the README.
- Next action: none for this phase.

## Phases 01 to 07

APPROVED by owner (2026-12-28) with the open items in the table. Run together at the owner's request. Full list of commands: `README.md`. Deviations: `docs/adr/0002-phase-01-07-deviations.md`.
Evidence is from a local TEST FIXTURE (`fixtures/site.ts`) and Google Chrome 159 on Linux (i5-1235U, 15 GiB).
One external site authorized by the owner was tested (section below).

| Phase | Status | Built | Open against the phase prompt |
| --- | --- | --- | --- |
| 01 Foundation | APPROVED | Monorepo, sandboxed renderer, typed IPC, utility-process engine, SQLite, projects, data folder chooser | Disk usage display |
| 02 Workstation UI | APPROVED | Docked panels, persisted layout, command palette, themes | No shadcn/Radix; no welcome/recent screen |
| 03 Browser and emulation | APPROVED | Isolated Chrome, device/network/CPU/locale emulation, state machine, per-project profile | No managed download or custom path; OOPIF and workers not instrumented or tested |
| 04 Telemetry and vitals | APPROVED | Vitals, long tasks, console, live charts, pause | An engine crash can lose the last 5 s of telemetry and requests, and all trace or CPU data; no BFCache/SPA route handling; no live range selection or threshold bands; not compared with DevTools values |
| 05 Network | APPROVED | Redirect-hop rows, phases, redaction, waterfall, origin grouping, JSON export | No range zoom inside the network panel (the timeline has it); no WebSocket frames |
| 06 Trace and CPU | APPROVED | Timeline with minimap, search, track toggles, annotations; flame chart and flame graph; long tasks reconciled with @paulirish/trace_engine 0.0.72 | Main thread only; no source maps; relations are a list, not a graph; no visual comparison with DevTools/Perfetto; frame rate during zoom not measured; cancel of a very long trace not tested |
| 07 Audits and findings | APPROVED | Lighthouse navigation, axe-core, raw export, rule-based findings | No authenticated audits, timespan or snapshot; no dedicated SEO checks beyond Lighthouse |

Also unverified: headed recording from the app, `pnpm dev` beyond start and renderer connect,
Lighthouse scores of the Lagball UI itself, screen reader behaviour.

Measurements (`pnpm bench`, generated stress data, one machine):

- 500k-event, 115 MB trace: index median 470 to 609 ms (target under 10 s), peak RSS 1163 MB, full-range query 11 ms.
- Packaged app: 10k requests open 0.1 to 0.4 s; search 33 to 37 ms; 500k-event timeline opens 0.8 s; five zooms 0.7 s.
- Lightweight monitoring overhead on CPU-bound work: median -0.4 to +2.2% across three runs of 15 pairs (target under 5%).
  Run ranges overlap, so treat it as an estimate.

### Gaps closed before Phase 08 (2026-12-28)

- Running recordings save telemetry, requests and the manifest every 5 s. Verified by killing the engine process
  mid-recording in the packaged app (test failed before the change, passes after). Cancel removes the saved data.
- Real site `https://sachu-dev.vercel.app/` (owner authorized), headless, unthrottled, one run per mode
  (`tests/site.perf.ts`): all recordings and the mobile Lighthouse audit completed. Request count was 29, 35 or 42
  across runs; plain Playwright without Lagball saw 29 to 37, so the page itself varies. The one failed request,
  `grainy-gradients.vercel.app/noise.svg` with HTTP 402, was confirmed with curl. LCP 1.9 to 3.2 s, so single
  runs vary widely. Lighthouse: Performance 67 to 73, Accessibility 73, Best Practices 96, SEO 100.
  Not compared with DevTools values. Headless runs without a GPU may inflate long-task counts.

Next action: none for these phases.

## Phases 08 to 12

Run together at the owner's request (2026-12-28). Status of all: APPROVED by owner (2026-12-28) with the open items in the table.
Decisions: `docs/adr/0003-phase-08-12-decisions.md`. Limits: `docs/limitations.md`. Numbers: `docs/benchmarks.md`.

| Phase | Built | Evidence | Open against the phase prompt |
| --- | --- | --- | --- |
| 08 Comparison, budgets, reports | Release labels, pinning, sorting, conditions check, medians and thresholds, trends, budgets, HTML and JSON reports | `compare.test.ts`, `journey.test.ts`, `labs.e2e.ts` | CPU hotspots are not compared |
| 09A Rendering | Frames, slow-frame threshold, layout shifts with boxes and images, bounded screenshots | `frames.test.ts`, `inspect.test.ts` at DPR 2.625 | Main thread only; not compared with DevTools values |
| 09B Memory | Snapshots, retained sizes, paths, comparison, allocation sampling | `heap.test.ts` on known graphs, leak and stable fixtures | Snapshot files cannot be imported; parsed in the engine process |
| 09C Coverage and resources | JS and CSS coverage, source view, source maps, treemap, images, fonts, third parties, DOM size | `coverage.test.ts`, `inspect.test.ts`, `labs.e2e.ts` | Workers not covered; CPU time per third party not shown |
| 10 Journeys and experiments | Editor, action capture, secrets, checks, named measures, alternating experiments | `automation.test.ts`, `journey.test.ts`, `labs.e2e.ts` | No Lighthouse timespan or snapshot, no Playwright trace |
| 11 Command line and export | Seven commands, exit codes, PDF, CSV, HAR, archive export and import | `cli.test.ts`, `reports.test.ts` | Not published as a package; export has no cancel button |
| 12 Hardening and distribution | Folder lock, fault tests, storage panel, retention, backup, `.deb`, notices, documentation | `storage.test.ts`, `inspect.test.ts`, `deb.e2e.ts` | None since 0.1.1: `apt` install and removal ran on GitHub |

Real site `https://boulevard-sable.vercel.app/` (owner authorized), headless, unthrottled:

- `tests/site.perf.ts`, one run per mode: all recordings and the mobile audit completed, 29 requests, none failed.
  LCP 680 to 904 ms, CLS 0.001. Lighthouse Performance 100, Accessibility 96, Best Practices 100, SEO 100. axe: color contrast.
  Plain Playwright without Lagball saw 27 requests and FCP 516 ms, so page load time varies between runs.
- Command line, 3 runs of 10 s: exit code 0, median LCP 604 ms, HTML, JSON and PDF reports written.

Faults with a test: crashed page, missing browser (simulated launch error), unwritable session folder (stands in for a full
disk), damaged database, version 3 database upgrade, killed engine, interrupted command line run.
Phase 13 was not started: the plan requires explicit approval of each item.
License: Apache-2.0, chosen by the owner on 2026-12-28.

## Windows and macOS installers

Requested by the owner. Built and tested on 2026-12-28 by `.github/workflows/installers.yml`, commit 313c3c9, run 52352765958:
Windows Server 2025 x64, macOS 15 Apple silicon and macOS 15 Intel all passed.

- Evidence per system: the installer is installed or copied, the app starts, stores a project and finds it again.
  The packaged app tests and the engine tests run too. Windows also checks the Start menu entry and the removal.
- It took eight runs. Failures led to the fixes in `CHANGELOG.md` and to steadier timing tests.
  One failure was not explained: on macOS Intel, the long task finding was missing once. The test now shows what was stored.
  Chrome's version changed during one run, which Lagball reported correctly. A Windows removal once left `lagball.exe`
  behind; the test now waits for the app to end first, and the cause is an assumption.
- Decisions: `docs/adr/0004-windows-and-macos.md`. Open: signing, a trial by hand on real computers.
- Release 0.1.1, approved by the owner: `.github/workflows/release.yml`, run 52357680843, collected the tested files, and
  installed, started and removed the Debian package with `apt` on Ubuntu 24.04.

Next action: none. Phase 13 and any publishing need a separate owner request.

## Release 0.2.0 (2026-12-28)

Requested by the owner: the redesigned interface and the website in `website/`.

- Installers run 52372886535, commit 8636551: Windows x64, macOS Apple silicon and macOS Intel passed.
- Release draft run 52374682385 installed, started and removed the Debian package with `apt`, then the release was published.
- The website is deployed at https://lagball.vercel.app, a temporary address. The repository has been public since 2026-12-29, with rulesets on the three release branches and on version tags.
- Open: signing, a trial by hand on Windows and macOS, a permanent website address.

## Debugging studio (2026-12-29)

Requested by the owner. Decisions: `docs/adr/0006-debug-browser.md`. Limits: `docs/limitations.md`.

- `tests/debug.test.ts`: 14 tests against real Chrome for elements, styles, console, breakpoints, source maps, storage,
  requests, conditions, a killed browser and shutdown while paused.
- `tests/studio.e2e.ts`: the same views in the packaged app, with axe on each of them in both themes.
- `https://boulevard-sable.vercel.app/` was opened in a visible debug browser: 20 requests, 10 scripts, styles and content read.
- Not tested: Windows and macOS, and by eye the overlays that Chrome draws over a page.

## Rename to Lagball and release 0.3.0 (2026-12-29)

Name and logo from the owner. Decisions: `docs/adr/0007-rename-to-lagball.md`. New: `tests/shell.e2e.ts` (tour, first
run, "Fix with AI", old data folder), `packages/analysis/src/issues.test.ts`, choosing an element in the mirrored page.

## Release 0.3.0 (2026-12-29)

- Published as Lagball 0.3.0 from Installers run 52545541125 (Windows and both macOS jobs passed; the Apple silicon job
  needed a rerun because GitHub had no machine for it).
- Not tried by hand on Windows or macOS. Upgrading an installed PULSE to the `lagball` Debian package is untested.
