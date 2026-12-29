# Lagball — Master Engineering Agent Loop

**Document version:** 1.0  
**Status:** Planning specification; no implementation has started.  
**Companion:** `LAGBALL-PHASE-PROMPTS.md` (the canonical phase-by-phase implementation plan).  
**Product:** Lagball — Advanced Web Performance Studio.

Place both files in the root of the Lagball project. This document is the permanent operating guide for a single coding assistant (Claude Code or Codex) and the human owner. Read both documents before making any change. If the documents disagree, do not silently choose a different architecture: record the conflict and ask for a decision. Explicit user decisions outrank this plan.

## 1. Mission and non-negotiable outcomes

Build an original, professional, standalone web performance engineering workstation. Lagball combines real browser instrumentation, reproducible testing, profiling, correlation and historical comparison. It is **not** a SaaS, a generic dashboard, a cloned proprietary UI, or an AI wrapper.

The target user is a frontend, full-stack, QA or performance engineer investigating an application they own or have authorization to test. Lagball must support localhost, authorized deployed sites and authenticated workflows using isolated browser contexts.

All results must originate from actual observations or explicitly identified algorithms operating on observations. Never invent metrics, substitute random values, present fixture data as live data, fabricate a score, or hide missing measurements. Clearly mark sampling estimates, audit simulations, provisional observations, unsupported features, incomplete captures and export redactions. The product can run with no mandatory paid service or hosted backend. Optional offline/online integrations must not break the core workflow.

Primary workflow: create project → configure environment → launch browser → record → investigate network/CPU/rendering evidence → compare baseline → retest → export. The five differentiators are a synchronized performance timeline, evidence-based causality explorer, performance diff engine, controlled experiment lab and journey profiler.

## 2. Product scope

| Module | Required capabilities | Release scope |
| --- | --- | --- |
| Projects | Local projects, environments, browser profiles, sessions, annotations, history, baseline selection | MVP |
| Browser Lab | Managed Chromium, isolated contexts, browser capability detection, navigation, responsive device emulation, CPU/network throttling, cache policy | MVP |
| Live Monitor | Real Web Vitals, navigation metrics, long tasks, heap counters, task occupancy, frame cadence, live requests/logs | MVP |
| Network Intelligence | Request lifecycle, waterfall, redirects, failures, cache/compression, protocol/initiator attribution, resource sizes | MVP |
| Performance Profiler | CDP browser tracing, normalized timeline, CPU sampling, flame chart/graph, call tree, bottom-up, main-thread blocking | MVP |
| Audit Engine | Lighthouse, audit evidence, accessibility and SEO, deterministic findings | MVP |
| Comparison & Budgets | Comparable runs, baselines, median/variation, metric deltas, configurable budgets, reports | MVP |
| Rendering Inspector | FPS estimate, slow frames, layout/paint/compositor evidence, layout-shift visualization, screenshot track | Advanced |
| Memory Lab | Heap usage, allocation samples, heap snapshots, object retention, suspected leak investigation | Advanced |
| Code & Resources | JS/CSS coverage, source maps, build-aware bundle analysis, DOM complexity, images/fonts, third-party scripts | Advanced |
| Journey & Experiments | Structured record/replay, Playwright scenarios, assertions, controlled blocking/cache/conditions | Advanced |
| Integration | CLI, CI-compatible exit codes, portable archives, JSON/HTML/PDF/CSV/HAR where appropriate | Basic exports MVP; remainder advanced |
| Optional AI | Evidence-grounded explanation, opt-in sharing only, no requirement for AI keys | Experimental |
| Future research | Real Android profiling, additional browser engines, OS telemetry, large-scale Perfetto/Rust acceleration | Experimental |

No feature may be described as complete solely because its UI exists. A capability may legitimately be marked not supported for a browser/version/configuration.

## 3. Technology decisions

| Concern | Chosen baseline |
| --- | --- |
| Desktop | Electron, separate trusted UI and managed Chromium |
| UI | React, TypeScript strict mode, Vite, Tailwind, shadcn/ui or Radix primitives, Dockview |
| State | Zustand for UI state; external indexed stores for high-volume data |
| Shared contracts | TypeScript and Zod runtime schemas |
| Browser | Playwright-managed compatible Chromium or approved Chrome for Testing build; record exact version |
| Instrumentation | Chrome DevTools Protocol (CDP), Playwright CDPSession adapter; direct browser WebSocket adapter only if required |
| Audits | Lighthouse Node integration, web-vitals attribution build, axe-core |
| Engine | Node.js in separate Electron utility process or managed child process; workers for expensive processing |
| Storage | SQLite + Drizzle with compatible driver (validate packaged Electron ABI); raw artifacts on filesystem |
| Visualizations | Canvas 2D for waterfalls/timelines/flames, uPlot for time-series, ECharts for analytical charts; TanStack Table/Virtual for large tables |
| Optional processing | Perfetto Trace Processor for difficult/large traces; Rust only after benchmark evidence |
| Tooling | pnpm workspace, Turborepo, Biome, Vitest, Playwright, Pino |
| Native packaging | Electron Forge, Linux .deb first; Windows and macOS later |
| Licensing | Apache-2.0 proposed; decide before publication after dependency and binary notices review |

Use stable, mutually compatible versions; pin a lockfile. Verify current API/version requirements during the feasibility spike using official docs and installed types. Avoid inventing unsupported methods. Check Electron/Node/Playwright/Lighthouse/SQLite packaging compatibility together. No unnecessary Next.js, Hono/Express server, Redis, PostgreSQL, Supabase, web hosting, authentication provider, cloud queue, or mandatory AI API. CLI imports the same engine directly without Electron. Tauri introduces unnecessary Node sidecar complexity for V1; do not switch without approval.

## 4. Architecture

```text
Trusted React renderer (no Node access)
   │ typed requests + bounded event streams
Preload contextBridge
   │ validated sender + versioned IPC
Electron main (window, lifecycle, OS permissions, dialog)
   │ MessagePort / process IPC
Local Node engine (job state, browser owner, orchestration)
   ├── Browser manager → isolated Chromium → real authorized website
   ├── CDP + Playwright + page Performance APIs
   ├── Audit runner (separate measurement session)
   ├── Bounded ingest → normalize clocks → analysis/index workers
   ├── SQLite single writer (metadata/summaries/indexes)
   └── Artifact store (raw traces/profiles/screenshots/reports)
Standalone CLI ── imports same engine/contracts/analysis/storage
```

The browser under test must not be the Electron UI renderer. Main process must stay responsive; no long-running parsing or browser work on main/UI thread. The engine owns browser lifecycle and instrumentation, not independent panels. Each browser process/context/job has explicit ownership and termination. No localhost server by default; CDP uses pipe or loopback where necessary and never exposes debugging publicly. No mandatory Internet access except target websites, first-run runtime installation or explicitly enabled integrations.

### Boundaries

- `contracts` has validated domain types, commands/events, errors and schema versions; no Electron dependency.
- `engine` orchestrates sessions; no React dependency.
- `browser-manager` and `cdp-client` own browser transport/capabilities/target registry; collectors consume adapters.
- `collectors` capture real events; keep browser-specific details at the boundary.
- `trace-engine` normalizes clocks, parses, indexes, aggregates.
- `analysis` contains deterministic testable findings, provenance and comparison rules.
- `storage` has migrations, repositories and artifact handling; no desktop imports.
- `visualization` performs high-volume rendering and hit testing independent of UI state.
- Desktop/CLI use shared engine APIs; no duplicate measurement implementations.

### Target monorepo

Create packages incrementally as required, not dozens of empty packages.

```text
lagball/
├── LAGBALL-AGENT-LOOP.md
├── LAGBALL-PHASE-PROMPTS.md
├── AGENTS.md                    # compact repo-specific instructions, references both master files
├── PROGRESS.md                  # append concise verified status per phase
├── apps/
│   ├── desktop/
│   │   ├── src/main/            # lifecycle, windows, IPC, engine host
│   │   ├── src/preload/         # narrow typed bridge
│   │   ├── src/renderer/        # screens, panels, stores, hooks, theme
│   │   └── forge.config.ts
│   ├── cli/
│   ├── extension/              # only if separately approved later
│   └── website/                # optional separate docs site, not needed for core
├── packages/
│   ├── contracts/
│   ├── engine/
│   ├── browser-manager/
│   ├── cdp-client/
│   ├── collectors/             # network, metrics, vitals, CPU, tracing, heap, coverage, rendering
│   ├── trace-engine/           # parsers, clocks, indexes, aggregation
│   ├── analysis/               # findings, regressions, budgets, correlations
│   ├── lighthouse-runner/
│   ├── playwright-runner/
│   ├── automation/
│   ├── storage/
│   ├── visualization/
│   ├── reports/
│   └── ui/
├── fixtures/                    # controlled demo pages, traces, profiles, scenarios
├── tests/                       # integration, E2E, performance
├── docs/                        # architecture, ADRs, protocols, design, benchmarks, release
├── pnpm-workspace.yaml
├── turbo.json
├── biome.json
├── package.json
└── LICENSE                      # when owner approves publication license
```

## 5. Measurement and data contracts

Version all persisted formats. Use typed event envelopes: event/session ID, sequence, source, type, target/frame/context identity, canonical relative timestamp in integer microseconds, duration where known, raw timestamp/clock domain, payload, schema version. Record per-metric units, algorithm version, source, sample window, evidence IDs and quality status. Preserve missingness; zero is a measured value, not a default.

- Clock sync: align page timeOrigin/performance.now, CDP monotonic seconds, trace timestamps and Node monotonic clock via recorded anchors; preserve original clocks and uncertainty. Re-anchor on navigation/context changes. Do not equate wall clock and monotonic clocks.
- Target registry: browser context, target/session, frame, execution context; recursively attach when warranted, handle OOPIFs/workers, target detach, navigation, crash. Record partial coverage.
- Session state: created → preparing → recording → stopping → processing → completed; explicit failed/cancelled and partial-artifact metadata. Idempotent stop/cancel; always clean up.
- Capture modes: lightweight, standard trace, deep CPU, memory, coverage, audit. Prevent conflicting collectors/duplicate throttling. Heavy modes must explain overhead.
- Streaming: bounded queues, batch IPC, source sequence IDs, backpressure, drop UI-only updates first, never silently drop required recorded events. Transfer buffers where supported. Live charts use bounded ring buffers. Prefer trace streaming and compressed on-disk artifacts.
- Store normalized metrics separately from raw data. Preserve original Lighthouse JSON and version. Browser trace and Playwright action trace differ. Audit simulated results never masquerade as unthrottled measurements.
- Baseline equivalence includes scenario/URL, device, browser version, network/CPU, headless/headed, cache/service-worker, collector mode, hardware/OS and algorithm versions. Different settings trigger warning/incomparable status.
- Statistics: repeated runs (3 minimum, 5+ for important comparisons), median and variation, absolute and relative change; require practical significance, not one noisy run. Do not claim causation from overlap.

### Suggested database

Projects, environments, profiles, sessions, session_targets, metrics, metric_samples, network_requests, artifacts, audits, findings, scenarios, scenario_runs, scenario_steps, baselines, comparisons, budgets, budget_results, annotations, workspace_layouts, schema migrations. Use foreign keys, WAL on local storage, one writer with short transactions, indexed project/session/time queries, checksums/format version/relative path on artifacts. Never put multi-GB trace blobs into normal SQL rows.

Artifact root inside application user-data directory, project/session hierarchy: manifest, trace, CPU profile, NDJSON requests, optional snapshots, Lighthouse JSON, screenshots, Playwright trace and indexes. Write temporary artifacts, finalize atomically where possible, reconcile DB/files after crashes, handle disk quotas. Preserve optional provenance and redaction manifest. Portable archive imports are untrusted; validate paths, sizes, archive entries, format and checksums.

### Proposed API contract

`projects.create/list/update/delete`, `environments.*`, `browser.capabilities/install`, `sessions.prepare/start/stop/cancel/get/list/subscribe`, `metrics.query`, `network.query`, `trace.queryRange`, `profiles.getCallTree`, `audits.run`, `scenarios.run/cancel`, `comparisons.create`, `budgets.evaluate`, `reports.export`, `artifacts.inspect/import/export`.

These names are proposed, not existing endpoints. Implement minimal typed contracts at each phase. Enforce Zod validation, sender allowlist, job/session IDs, structured errors, timeout, cancellation, pagination, restricted file operations. Do not expose raw IPC, arbitrary shell commands or filesystem access.

## 6. Design direction and UX

Create an original, dense, dark engineering workstation (optional light theme). Base #11171D, surface #202932, accent #4DDFC0, text #E8EEF3 are suggested tokens; semantic colors for network, scripting, rendering, memory and warning. Geist/Inter plus readable monospace for technical values. Do not copy DevTools, VS Code or other proprietary interfaces pixel for pixel. Use sharp/subtle radii, minimal gradients, reduced-motion support, keyboard navigation and accessible contrast.

App shell: compact top project/environment/browser/record toolbar; left module rail; resizable central workspace; right evidence inspector; bottom logs/status; command palette; dock groups, persisted layout, reset, focus and shortcuts. Shared selection: project, session, target, range, event, filters. Clicking evidence cross-highlights related tracks and opens source/metadata; only state with real functionality. Always show recording state, measured vs unavailable, collector mode/overhead and errors; avoid decorative score cards. Big trace rendering must virtualize tracks/tables; use canvas + spatial/interval index and min/max overview aggregation. Provide readable tabular alternatives and keyboard selections.

Required screens over phases: welcome/projects, browser setup, recording setup, live monitor, network inspector, timeline, CPU profiler, audit workspace, findings, comparison, history, budgets, memory, rendering, Web Vitals inspector, coverage, bundles, DOM, resources, scenarios, run results, experiment lab, reports, settings, workspace manager. Empty states explain the actual next action; test fixtures must be clearly tagged and never shipped as real live observations. Screens should be dockable panels when useful rather than disconnected dashboards.

## 7. Security, privacy and limits

- Electron sandbox, contextIsolation true, nodeIntegration false, strict CSP, safe custom local UI origin, no remote navigation in privileged UI, validated IPC sender. Open targets in separate sandboxed browser. Keep dependencies updated.
- Use explicit isolated profiles, authorized targets only; no extraction of personal Chrome profile credentials. Chrome default-profile remote-debug restrictions require supported isolated automation workflow. Do not disable Chromium sandbox or TLS validation. Permit authorized HTTP localhost.
- Redact auth/cookie/API tokens, sensitive URL params, input values, bodies by default. Secret-bearing full trace/DOM/heap/screenshot artifacts require explicit capture and export consent. Saved browser auth is separate secret storage, OS-backed if available, and never in reports/archive by default.
- Treat all target-supplied strings, imported archives, source maps/reports and network fields as untrusted. No HTML execution from raw content; no arbitrary source-map fetch/file traversal. Bound parser sizes; escape report text; no remote asset dependencies in offline reports.
- No telemetry upload or external AI enabled by default. Explicit provider and minimized, redacted context only with user approval.
- Defaults: one heavy session, standard recording max 60s, live ring buffer, optional screenshots off, deep memory explicitly activated, storage warning around 5 GB; choose actual caps via benchmarks. Cancel work, recover interrupted jobs, clean up on shutdown.
- Never present local lab data as field p75 compliance. Mobile emulation is not physical mobile hardware. CPU profiling is sampled; FPS from rAF is not presented-frame count. Memory growth is not proof of leak. Coverage is scenario-specific; exact bundle composition needs build metadata/maps. Automated a11y/SEO cannot guarantee compliance/rank. Generic browser traces cannot reliably identify backend database costs, every framework component render or exact hydration completion.

## 8. Engineering standards

- Strict types at boundaries; avoid unsafe casts, unnecessary any, duplicated logic, massive components, global mutable recording state, event-listener leaks or unbounded buffers.
- Use meaningful names, small cohesive modules and predictable error handling. Keep existing behavior; no unrelated restyling/refactoring.
- Prefer proven libraries for commodity work; build original orchestration, measurement normalization, diagnostics and visualization. Avoid unnecessary dependencies and wrappers.
- Record version pins, architectural tradeoffs and new risks in ADRs. No license-obscure code copying.
- Write real tests for metric math, parser behavior, redirects, clock sync, cancellation, redaction, comparison, UI workflows and platform packaging. Real local fixture pages are the primary truth set. Use targeted tests/checks appropriate to touched scope and phase; do not blindly run every package.json script at each phase completion. Full verification at milestone gates, and clearly report anything not run. Never remove or weaken tests to pass.
- Before declaring success, verify at least one real browser path for features whose acceptance requires browser data. If runtime unavailable, mark blocked and show exact command/error. Do not fake successful test results.
- Make small reversible changes. Never delete existing files, reset changes, overwrite user edits, change external services, install paid tools, push, publish, create GitHub repositories or set up remote CI without approval. Local Git is optional; if already a Git repo, inspect changes and preserve user work; commits only with owner permission.

## 9. Single-agent implementation workflow

Use one coding assistant of your choice. No multi-agent delegation, cross-agent review, parallel implementation, orchestration scripts, or Claude/Codex collaboration is required. The human owner decides when to begin and advance each phase.

### Per-phase execution loop

1. Read this file, the companion phase file, PROGRESS.md, relevant ADRs and existing repository state. Identify the requested phase; if unspecified, propose Phase 00 and wait for owner approval.
2. Present a concise scope, planned changes, required dependencies, risks and acceptance criteria. Respect existing user changes. Do not implement future phases early.
3. Implement only the approved phase in small, coherent changes. Add focused tests/fixtures and associated documentation where needed.
4. Self-review the implementation against the phase requirements: real data provenance, correctness, error/cancellation behavior, security, resource limits, UX and architecture boundaries. Fix observed issues within scope.
5. Perform targeted verification required by this phase. Report exact commands/results and evidence, and clearly identify anything not verified. Do not blindly run every package.json script at the end of each phase; use full milestone checks where listed. If the browser or platform is unavailable, mark blocked or unverified rather than substituting mock outputs.
6. Update PROGRESS.md with actual completion, changed files, tests/evidence, blockers and the next requested decision. Mark AWAITING_OWNER_APPROVAL only when acceptance criteria are satisfied; otherwise mark CHANGES_REQUIRED or BLOCKED and explain.
7. Stop for the owner's approval. Do not start the next phase automatically. Correct any additional issues requested by the owner before proceeding.

### Phase completion report

```text
Phase: NN — title
Status: PLANNED | IN_PROGRESS | CHANGES_REQUIRED | BLOCKED | AWAITING_OWNER_APPROVAL | APPROVED
Scope and acceptance:
Changed files:
Architecture decisions/deviations:
Real data evidence:
Verification commands and results:
Known limitations / unverified items:
Next action (one explicit action):
```

## 10. Milestone gates and benchmarks

| Gate | Required |
| --- | --- |
| Feasibility | Real browser, CDP request/profile/trace, page metrics, Lighthouse and persistence validated or blockers documented |
| Core capture | Secure local session, clean start/stop/cancel, real telemetry, correct network identity, persisted/reopened recordings |
| MVP | Timeline/CPU/network/audit/history/comparison/budgets, offline exports, controlled fixture tests, Linux install smoke test |
| Advanced | Memory/coverage/rendering/automation verified with evidence; limitations surfaced |
| V1 | CLI/shared engine, robust archive safety, packaging tests by supported OS/arch, release docs and actual benchmarks |

Proposed reference-workload targets, not existing results: UI startup <3 s; normal low-overhead telemetry display lag <250 ms; smooth timeline near 60 FPS; indexed range query <500 ms; 500k events minimum; 100 MB fixture parse <10 s; usable 10k-row network table; lightweight monitoring median overhead <5% on controlled test; zero required-event loss within documented capacity; no orphan browser processes in cleanup tests; 80% branch coverage for core processing where feasible; no known secrets in default export regression tests. Measure on named reference hardware/browser/runtime with fixture versions, iteration counts and variance. Revise targets openly if a realistic machine cannot achieve them.

## 11. Release and costs

Linux (Ubuntu x64) is initial development/packaging target. Later verify Windows x64 and macOS Intel/Apple Silicon on proper hosts; add other architectures only when tested. Forge .deb first; portable archive/RPM optional. Windows installer and macOS DMG/ZIP later; signing/notarization and runners can incur cost. Browser runtime install/download with user approval, version verification and clear dependency instructions. No paid infrastructure or monthly backend service is required. Do not start release automation, create GitHub resources, publish a package or spend money without permission. Keep public documentation, attribution, third-party notices, SECURITY/CONTRIBUTING and a reproducible benchmark report ready when approved. CV claims must reflect implemented and measured work only.

## 12. First prompt to give your coding assistant

Copy both master files to the empty project directory and open that directory in Claude Code or Codex. Use:

> Read LAGBALL-AGENT-LOOP.md and LAGBALL-PHASE-PROMPTS.md in full. You are the sole implementation agent for Lagball. Inspect the current workspace without changing unrelated files. Begin only Phase 00 (technical feasibility) from the phase file after presenting its concise plan and required local checks. Follow the agreed architecture, real-measurement policy, free/local-first constraints and completion report format. Do not implement later phases, delegate to other agents, add GitHub/remote CI, deploy anything, or run unrelated package.json scripts. Perform targeted verification required by this phase, record actual results and blockers, and stop for my approval before beginning another phase. Do not claim measurements without real browser evidence.

For subsequent phases, explicitly request the next phase number. The assistant should read the master files and progress, implement that phase and stop for approval.

## 13. Reference material (official)

- Electron security/process model: https://www.electronjs.org/docs/latest/tutorial/security and https://www.electronjs.org/docs/latest/tutorial/process-model
- Electron Forge: https://www.electronforge.io/
- CDP: https://chromedevtools.github.io/devtools-protocol/
- Playwright CDPSession and browser/auth docs: https://playwright.dev/docs/api/class-cdpsession ; https://playwright.dev/docs/browsers ; https://playwright.dev/docs/auth
- Lighthouse and user flows: https://github.com/GoogleChrome/lighthouse ; https://github.com/GoogleChrome/lighthouse/blob/main/docs/user-flows.md
- Web Vitals: https://web.dev/articles/vitals ; https://github.com/GoogleChrome/web-vitals
- Chrome for Testing: https://github.com/GoogleChromeLabs/chrome-for-testing
- Perfetto: https://perfetto.dev/docs/
- SQLite WAL: https://www.sqlite.org/wal.html
- React/Vite/TypeScript: https://react.dev/ ; https://vite.dev/ ; https://www.typescriptlang.org/docs/
- pnpm/Turborepo/Biome: https://pnpm.io/ ; https://turborepo.com/docs ; https://biomejs.dev/
- Dockview/uPlot/ECharts: https://dockview.dev/ ; https://github.com/leeoniya/uPlot ; https://echarts.apache.org/en/index.html
- TanStack Table/Virtual: https://tanstack.com/table/latest ; https://tanstack.com/virtual/latest
- Drizzle: https://orm.drizzle.team/
- axe-core: https://github.com/dequelabs/axe-core
- Vitest: https://vitest.dev/
- Speedscope (reference, do not clone interface): https://github.com/jlfwong/speedscope

These references support future feasibility validation; this document is a plan, not a tested implementation.
