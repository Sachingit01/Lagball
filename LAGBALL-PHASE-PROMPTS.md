# Lagball — Detailed Phase Implementation Prompts

**Version:** 1.0  
**Companion:** `LAGBALL-AGENT-LOOP.md` (permanent engineering rules, architecture, technology choices, product scope and single-agent operating workflow).  
**Status:** Planning documents only. No implementation has started.

## How to use this file

Put both Markdown files in the project root. Use Claude Code **or** Codex; there is no requirement to connect them, delegate work or use multiple agents. Ask the assistant to read both files and implement **one numbered phase at a time**. The phase descriptions below are ready-to-use prompts. Every phase inherits the master file. Before work, confirm the scope and assumptions; after work, self-review, perform relevant focused verification, update PROGRESS.md, and stop for the owner's approval.

Do not create a GitHub repository, configure remote CI, publish, deploy, spend money or run unrelated scripts. Local checks required for each phase are essential; full test suites are appropriate at release gates, not automatically after every small task. Do not claim a phase complete if real browser validation is unavailable. No fake metrics, hardcoded live chart readings, placeholder success or silently unsupported features. Fixtures used in verification must be explicitly labeled.

## Roadmap and dependencies

| Phase | Scope | Prerequisite | Release |
| --- | --- | --- | --- |
| 00 | Technical feasibility | None | Proof of concept |
| 01 | Local application and engine foundation | 00 | Core |
| 02 | Developer workstation UI and workspaces | 01 | Core |
| 03 | Browser lifecycle, CDP and emulation | 01–02 | Core |
| 04 | Live metrics and Web Vitals | 03 | Core |
| 05 | Network inspector and waterfall | 03–04 | Core |
| 06 | Trace and CPU profiler | 04–05 | Core |
| 07 | Lighthouse, accessibility, SEO and findings | 03–06 | Core |
| 08 | History, performance diff, budgets and initial reports | 04–07 | MVP |
| 09A | Rendering, FPS and layout shifts | 06 | Advanced |
| 09B | Memory lab | 03, 06 | Advanced |
| 09C | Coverage, source maps, bundles and resource intelligence | 05–06 | Advanced |
| 10 | Journey automation and experiments | 03–09 | Advanced |
| 11 | CLI, portable recording and reporting | 08, 10 | V1 |
| 12 | Hardening, cross-platform distribution and release | 08/11 | MVP checkpoint / V1 |
| 13 | Optional research and AI | 12 | Experimental |

For an early Linux MVP, execute Phase 12's MVP checkpoint immediately after Phase 08, then return to Phase 09A. Do not wait for all advanced features to release a useful version. Phase 11's CI-compatible CLI must not depend on actual GitHub setup; the owner can add remote integration later.

---

## Phase 00 — Technical feasibility and engineering proof

**Goal:** Prove real instrumentation works on the development machine before investing in application scaffolding.

### Prompt

Implement a small, disposable proof-of-concept or clearly isolated `spikes/` area. Inspect the existing workspace and installed Node/pnpm/Chrome/Chromium first. Do not assume machine resources or installed browser versions. Select compatible Electron, Node, Playwright, Lighthouse and SQLite driver versions; document choices and lock dependencies where installed. Request approval before system-wide installs or large downloads.

1. Start a controlled local fixture site with a delayed image, known request timings, deliberate long JavaScript task, layout shift and clickable interaction. It is a test fixture, not fake production telemetry.
2. Launch a dedicated managed Chromium (headed and/or headless as supported), using an isolated context/profile; do not attach to a normal personal browser.
3. Establish typed target CDP session, record browser version, enable Network and collect actual request/response/completion/failure events.
4. Inject web-vitals attribution and supported PerformanceObservers before navigation; record observed values and missing states. Exercise an interaction so observed INP can be inspected if supported.
5. Collect CPU sample profile (start/stop), collect a small browser trace with suitable categories and finalize to disk. Validate trace format with parser or trusted viewer.
6. Run Lighthouse programmatically in a separate controlled browser/session. Persist original Lighthouse result and relevant audit metadata.
7. Verify simple storage of session metadata and artifact references in SQLite. Assess Electron native ABI packaging interaction if using native driver; identify alternative compatible driver if blocked.
8. Run a small repeated lightweight instrumentation versus uninstrumented experiment; record hardware/runtime, methodology, actual values and variability. Do not report universal accuracy or claim a target has been achieved without data.
9. Record API compatibility findings (CDP experimental/unsupported commands, clock sources, Lighthouse browser requirements, browser install dependencies, Linux sandbox). Create ADR with chosen stack and outstanding risks.

### Deliverables

- Isolated feasibility script(s), deterministic local fixture, one or more real bounded artifacts, results summary and ADR.
- Reproduction instructions; actual browser and package versions; explicit blockers; no full application UI yet.

### Acceptance

- Real local navigation and browser request events observed; valid CPU and trace artifacts; Lighthouse JSON opened; Web Vitals show real observations or documented unsupported/missing status; one recording saved/reloaded.
- Browser/session/process cleanly terminated. No exposed remote debug interface, disabled sandbox or insecure workaround.
- If environment lacks Chromium/runtime permissions, report exact obstacle and mark phase BLOCKED. Do not invent data or assert proof.

---

## Phase 01 — Local foundation and application architecture

**Goal:** Create the minimal production-oriented monorepo and a secure desktop/engine separation.

### Prompt

Build pnpm workspace with Turborepo, Electron Forge and Vite React TypeScript renderer. Keep dependencies pinned to Phase 00 compatibility findings. Add Biome and Vitest configuration, strict TS, workspace imports. Create only packages currently needed, but preserve boundaries defined by the master.

- Main process: create trusted desktop window, lifecycle, native dialogs, central IPC registry, safe exit.
- Preload: narrow typed contextBridge API; context isolation and renderer sandbox; prohibit Node integration, arbitrary IPC/shell/path access and remote navigation.
- Engine: independent Node-compatible package, job/state machine, cancellation, structured errors, logger, process isolation via utility process/managed child process, request correlation and event stream.
- Contracts: Zod commands/events, typed errors, session/config/metric/artifact entities, schema versioning. Register minimal commands for project management, environment management, session operations and capability query.
- Storage: application user-data directory, SQLite migrations, one writer, foreign keys and WAL, indexes, repository CRUD. Projects, environments, profiles, sessions, artifacts, migrations; extend schema in relevant phases. Artifact manifest/checksum/temp writes and crash reconciliation design.
- Add persistent settings and safe storage-path chooser. Display disk quota/usage later; initial storage errors are visible.
- Create minimal shell and working project list/new/edit/delete with confirmation for deletions. Create PROGRESS.md and short AGENTS.md referencing the master documents. Document dev launch and troubleshooting.

### Acceptance and focused verification

- App launches as a native desktop app; project/environment can be created and survives restart; invalid command is rejected; browser content never runs in privileged UI.
- Engine process can respond to health check, cancel job and shut down without renderer freezing/orphan processes.
- Migrations and repository tests pass on temp DB; malformed payload/path handling tested; no mandatory server or login.
- Validate package import boundaries and target format. If native driver fails to package, resolve before core data work, or clearly block.

---

## Phase 02 — Original developer-tool workstation UI

**Goal:** Establish professional workspace UX, without making a simulated data dashboard.

### Prompt

Build a responsive desktop-oriented interface using React, Tailwind, shadcn/Radix and Dockview, with original Lagball design tokens and scalable component patterns. Prioritize efficient workstation use at common laptop sizes, not landing-page aesthetics.

- Welcome/recent projects, project manager, environment configuration, browser setup, recording setup.
- Top toolbar: project/environment selector, device profile, browser status, record/stop/cancel, session selection, command palette.
- Compact side navigation: Overview, Live, Network, Performance, Audits, Comparisons, future module entries only when appropriate; do not pretend unavailable modules work.
- Central workspace: dockable resize/drag tabs, split groups and optional collapsible inspector/bottom logs. Persist workspace layouts and restore/reset them. Guard invalid saved layouts after upgrades.
- Shared selection store: project/session/target/time range/event/filter; high-volume data must not live in React state.
- Implement consistent empty/loading/error/partial/unsupported states, focus order, tooltips, keyboard shortcuts, reduced motion, light theme optional. Provide a real action for every visible control or visibly disable pending actions.
- Establish reuse for inspector, metric unit/quality display, filter bar, virtualized table, status, contextual help and panel header. Semantic colors, keyboard-accessible tables, legibility and contrast.
- Provide design token/interaction guidelines. UI can use explicitly labeled static fixtures in isolated stories/dev tests; production default should show no recording until actual data arrives.

### Acceptance

- Project and settings controls are functional, workspaces resize/dock/restore across restart, keyboard navigation works, no clipping at supported laptop sizes, no misleading mock metrics.
- Main shell remains responsive under a test of large UI-only data; no expensive DOM rendering strategy adopted for future trace.
- Screens and interactions are distinct from proprietary developer-tool interfaces. Verify layout manually or focused UI tests.

---

## Phase 03 — Browser lifecycle, CDP and emulation engine

**Goal:** Own a real browser session from setup to cleanup.

### Prompt

Implement browser-manager, cdp-client and engine session orchestration. Use Phase 00 decisions; avoid prematurely implementing a direct transport if Playwright covers scope.

- Detect supported managed browser version and custom path (custom optional), first-run approved download with progress/version verification and dependency errors; maintain compatibility metadata.
- Launch separate sandboxed Chromium in isolated profiles/browser contexts. Browser setup, discover tabs/frames/workers, attach page sessions and browser-level session where needed. Implement target registry, flattened/recursive target attach where appropriate, OOPIF and context changes, cleanup listeners, graceful timeout.
- Supported version and command detection; typed send/subscribe/detach; handle target closed, crashed, connection rejected, stale target, navigation and shutdown. Do not rely on deprecated CDP APIs if supported alternatives exist.
- Capture mode registry; a single owner controls tracing/profiling/throttling and cleanup. Implement session state machine (created/preparing/recording/stopping/processing/completed/failed/cancelled), cancellation and partial recording manifest.
- Add viewport/device scale, UA/touch, orientation, locale/timezone, headed/headless, CPU slowdown and network simulation where supported, offline, cold/warm cache, explicit service-worker behavior. Define cold/warm semantics, do not double-throttle audits.
- Real browser controls and native browser window; browser preview/screenshots optional, not Electron privileged remote content. Show effective settings and warn about emulation limitations.
- Auth workflows: manual authorized login in project-isolated persistent context or explicitly saved session state; never scrape default Chrome profile; no secrets in normal artifacts. Protect auth storage and allow deletion. Defer app-specific login automation to Phase 10.
- Store per-session effective version/settings and target/capability metadata. Implement exactly-once terminal state and robust teardown.

### Acceptance

- Navigate real localhost and an authorized external site in supported environment. Device and throttle settings actually applied, verified through browser APIs and controlled fixture. A cancellation and browser crash have clear state; stop cleans resources.
- Multiple frames/targets tracked where available; unsupported commands produce structured errors/unknown status. No public debugging port or default personal profile.
- Focused browser lifecycle tests and session transition tests; restart without abandoned active jobs.

---

## Phase 04 — Live telemetry and Core Web Vitals

**Goal:** Stream real measurements into the workstation at low overhead.

### Prompt

Implement typed collectors, page pre-navigation instrumentation, timestamp normalization and lightweight metrics mode.

- Collect browser PerformanceObserver navigation/resource timing/FCP/LCP/layout shift/longtask/event timing as supported; use web-vitals attribution for LCP, CLS and INP. Track lifecycle (visibility, navigation, BFCache, SPA route boundaries only if explicitly supported), provisional/finalized states and frame-level limitations; never compute fake INP for no interactions.
- Collect TTFB, timing milestones, JS heap usage, DOM counters, CDP Performance metrics deltas and task occupancy estimate. Estimate frame cadence from rAF; label as rAF cadence, not true presented FPS. Capture console/errors with redaction. Handle metric resets and per-target changes.
- Use capabilities and source-specific clocks. Define recording-relative microseconds with clock anchors/uncertainty, retain raw clocks. Do not mix wall epoch and monotonic times.
- Build bounded event ingest, validated schema, sequences, batched MessagePort telemetry, throttled presentation, ring buffer, backpressure, explicit dropped/partial state. Persist periodic summary and metric samples. Keep heavy work outside main/renderer.
- Live Monitor: actual metric cards and time-series uPlot, state/provenance badges, thresholds/reference bands, timeline markers, request activity and console. Select recording, viewport and time range. Show missing/provisional clearly and support pause display without stopping collection.
- Web Vitals detail: LCP element/resource and component delays when observable, INP input/processing/presentation attribution, CLS sources. User-visible browser limitation notes. Lab vs field explicit; field thresholds LCP ≤2.5s, INP ≤200ms, CLS ≤0.10 are guidance, field compliance needs representative p75 data.
- Add metric schema/index query and UI performance safeguards. No fabricated score.

### Acceptance

- Fixture produces real FCP/LCP, input/shift/longtask observations when supported. No interaction -> INP missing, not zero. Compare accessible metrics to in-page API/DevTools in same run and explain discrepancies.
- Raw and persisted samples align to timeline including navigation changes within recorded uncertainty, no negative derived durations silently accepted.
- Live updates responsive; bounded buffers under load, capture loss visible, after stop data persisted and reopened. Report measured monitoring overhead.

---

## Phase 05 — Network Intelligence and waterfall

**Goal:** Provide accurate request lifecycle and resource analysis.

### Prompt

Implement Network collector and normalized request model, including events requestWillBeSent/extra info, responseReceived/extra info, dataReceived, loadingFinished/failed, cache and priorities where available. Use composite session + target + request ID + redirect-hop identity. Handle out-of-order extra-info, redirect chains, streaming and unfinished requests; preserve available bytes and distinguish transfer vs decoded/content sizes from actual fields. Track resource type, status, method, protocol, connection, initiator and target/frame.

- Compute waterfall phases from supported response timing offsets (queue/stalled estimate, DNS, connection/TLS, send, wait, receive). Avoid double-counting TLS inside connection time and use unavailable markers for reused connections or missing data. Preserve raw timings and start/end/failed/cancel states.
- Cache: explicit indicators for memory/disk/cache/service-worker/revalidation when available; headers Cache-Control/ETag/Last-Modified/Content-Encoding; compressed vs decoded only if reliable. Avoid treating cached zero-byte transfer as missing resource.
- Create SQL normalized request rows and indexes; raw events compressed optionally. Redact URL tokens, auth/cookie headers, request/response bodies excluded by default. No unsolicited body download.
- UI: virtualized sortable/filterable network table, search by URL/type/domain/status/size, waterfall Canvas 2D aligned to shared selection clock, row inspector with safe headers/timing/initiator/related events. Group origin and first/third party configurable; basic resource summary.
- Test 10k requests with deterministic synthetic load fixture clearly identified as stress data; no fake production measurements. Support key selection and range zoom and export sanitized JSON, defer HAR to 11.

### Acceptance

- Controlled local fixture covers redirects, errors, cache hit/revalidate, delayed response, mixed resource types, CORS and out-of-order events. Timing arithmetic verified including missing values. Real waterfall aligns with recorded lifecycle.
- Request count/size calculations reconcile with supported observations; no duplicate redirect rows; sensitive data excluded; large list/waterfall responsive.
- Save/reopen request records; row selection highlights shared time range. Record partial session failures and dropped events.

---

## Phase 06 — Performance trace, CPU profiler and correlation

**Goal:** Build the technical centerpiece: synchronized runtime execution and network evidence.

### Prompt

Implement trace-engine and CPU collector using browser-level CDP Tracing where supported and page/worker Profiler.start/stop. Pin trace category configuration and document event-name/version compatibility. Support streamed ReturnAsStream/IO where available, processing off-main/UI thread; finalize raw trace and metadata. Do not turn all heavyweight collectors on simultaneously. Handle incomplete/truncated traces and buffer warnings.

- Parse supported trace event types: duration (X), begin/end pairs, instant, counters and metadata; validate malformed/overlap/unknown events without misrepresenting. Track process/thread/target mapping; preserve unknown events for inspection. Use intervals, typed arrays, sorted indexes and worker processing. Consider Perfetto only if benchmarks justify complexity.
- Normalize/categorize scripting, parse, style, layout, paint, compositor, input, GC and idle where inferable; long tasks >50 ms, blocking portion max(0,duration-50). Define interval for aggregate blocking; do not call arbitrary time-range sum Lighthouse TBT.
- CPU profile: reconstruct sampled stack from nodes/samples/timeDeltas, correct sample-duration weighting, self/inclusive estimated time, call tree, bottom-up aggregation, script/URL/source positions and search. Distinguish chronological flame *chart* from aggregated flame *graph*. Per-target scope and sample uncertainty are visible. Source-map enrichment later.
- Build multi-track Canvas timeline: minimap, pan/zoom, range select, virtualization, track collapse, shared cursor/search, event detail, keyboard accessibility, annotations. Query visible time range + level of detail; draw only relevant events, retain spikes, use hit-test index; avoid thousands of DOM nodes. Show network, main thread, vitals and CPU tracks, others later.
- Implement relationship model: observed initiator, overlap, attributed-to, experimentally affected. Links cross-select request/script/task/metric/interaction when evidence supports it. Temporal coincidence not causation. Show evidence confidence and source.
- UI: timeline and CPU workspaces, CPU table, source location in inspector, summaries for selected range, evidence navigation. Save raw .cpuprofile/trace and indexes; allow sanitized export later.

### Acceptance

- Real fixture with known synchronous blocking function produces long task and sampled function; reconstructed tree and timing reconcile with profile samples within methodology.
- User can zoom/select/inspect trace, navigate related requests and CPU functions, save/reopen. Invalid trace events do not crash engine. Record target/source limitations.
- Benchmarks for 100MB/500k events and visible-range render; report reference hardware, processing time, peak memory, interaction FPS/latency, and deviations from master targets. Benchmark fixture can be generated and labeled; never show results as existing until measured.
- Run parser, clock and aggregation tests; compare at least one real trace against compatible DevTools/Perfetto output. Test stop/cancel on long trace and verify cleanup.

---

## Phase 07 — Lighthouse, accessibility, SEO and findings

**Goal:** Integrate trustworthy audits and evidence-grounded recommendations.

### Prompt

Implement dedicated Lighthouse runner, starting with navigation mode; evaluate supported snapshot/timespan user-flow API for future journey mode. Control browser ownership and avoid external collectors changing test conditions. Preserve original result, version, flags, viewport, throttling method (simulated/applied), run warnings/errors, environment and artifact refs. Do not override metric algorithms or imply all scores are raw observations.

- Support Lighthouse performance, accessibility, best practices and SEO categories available in pinned release. Handle failed/not-applicable/unsupported audits honestly. Support authorized authenticated isolated browser flow when compatible.
- Integrate axe-core for current page state with actual violations, nodes and test context; expose manual checks for keyboard/navigation, screen readers and visual context. Do not claim WCAG certification. Technical SEO checks metadata/canonical/headings/crawlability/language where appropriate; no ranking guarantees.
- Audit workspace with categories, opportunities, evidence, source docs, raw result view/export and compare-ready fields. Clearly separate actual measurement vs audit-model estimate.
- Deterministic findings engine: rule ID/version, severity, scope, evidence refs, measured/estimated impact, confidence, suggested fix, verification steps. Initial rules: slow LCP resource/render attribution, eligible long tasks, excessive transferred resources, caching/compression opportunities, accessibility and SEO findings. Use measured evidence and rule context; avoid false claims.
- Findings explorer with filters, links to source events/resources and actionable retest. Basic causal explorer relationship graph shared with Phase 06. Do not introduce AI dependency.

### Acceptance

- Run actual Lighthouse on local fixture and authorized site if available; saved original JSON matches normalized selected values. No duplicate throttling. Display unavailable/missing audits properly, support cancellation/errors.
- axe-core controlled fixture detects expected issue and link; findings references point to real measurements. Verify rule conditions and false-positive guards.
- Audit and profiler data distinctly labeled. Reports can use versioned source metadata; no invented savings or guaranteed accessibility/SEO.

---

## Phase 08 — Baselines, comparison, budgets and MVP reports

**Goal:** Turn Lagball from one-time inspection into a repeatable engineering tool.

### Prompt

Implement local historical sessions, baseline selection, comparisons, budgets, summary and basic reports. Store measurement provenance and configuration signature.

- History: group by project/environment/scenario and compatible settings, sort/filter/delete with confirmation, annotate release/Git hash manually as optional, pin baseline; no GitHub integration.
- Canonical comparison configuration covers browser/version, device, CPU/network, cache/service-worker, headed/headless, collector/method versions, target URL/scenario, OS/hardware. Warn or disallow automatic regression judgment on materially incompatible runs.
- Compute baseline/candidate metric delta absolute/relative (baseline zero or missing -> appropriate unavailable), directionality, repeated-run median and variability (3 minimum, prefer 5+), practical thresholds. Retain individual results; don't overstate statistical certainty or field percentiles. Compare network added/removed/changed resources by safe normalized identity, timing/size and metric-linked evidence; CPU hotspots if stable source identities.
- Budget model absolute and relative, warning/fail, resource scope, missing/incomplete policy; independent from metric quality. Support configurable LCP/INP/CLS/TBT/script bytes/total bytes/request counts/audit values; example presets not universal standards.
- UI: comparison workspace side-by-side, delta charts, confidence/variance, filters and evidence; history trends over comparable sessions; budget editing and evaluated outcome; findings drilldown; user can repeat same config and mark improvement.
- Basic professional JSON/HTML report with measured metrics, configuration, lineage, limitations, findings, comparisons and retest steps. Local safe template, escaping, no untrusted HTML/external assets, redaction review. Do not export auth/body/secret artifacts by default.
- Build a full demo using controlled slow vs improved versions (deliberately labeled fixture) and real runs; show evidence that a particular resource/task changed, not just score.

### Acceptance — MVP gate

- Create project → record slow fixture → inspect network/CPU → audit → compare actual repeated improved runs → evaluate budgets → export and reopen history. All actual metrics come from captured data.
- Tests for missing/zero baseline, mixed units, version mismatch, warning/fail, variability, no regression vs practical regression, partial data. Basic report downloads/opens safely and redaction verified.
- Review MVP completeness, resource usage, errors and usability. Owner may approve Phase 12 MVP checkpoint for Linux release here. No deep heap/replay/CLI requirement for MVP.

---

## Phase 09A — Rendering, FPS and layout stability

**Goal:** Investigate jank, render bottlenecks and instability.

### Prompt

Extend trace categories carefully to capture style recalculation, layouts, paints, composites and frame events as available. Connect rAF estimates and compositor evidence separately; note display refresh rate, background throttling and sampling limitations. Identify slow frames using configurable refresh-relative thresholds, not hard-coded universal 60Hz. Collect layout-shift entries and eligible session windows, recent-input exclusion, sources with previous/current rects and viewport context; use screenshot track opt-in and privacy warning. Capture via controlled screenshot sampling, not unbounded capture.

Build Rendering Inspector: frame durations/estimated FPS, layout and paint events, annotated selected layout shift, side-by-side before/after snapshots if actually captured, overlay old/new boxes mapped to viewport/DPR, evidence timeline and event inspector. Distinguish victim element from root cause. Report observed font/image-associated changes as possible leads, not proof.

### Acceptance

- Controlled fixture with animation jank and measurable shifts displays real events; recent-input-excluded entries handled correctly; unknown compositor data labeled. Coordinate mapping verified at non-1 DPR/responsive viewports.
- Screenshot-disabled recording works with no screenshot artifacts. Opt-in screenshots not included in default export. Trace captures bounded and cancellable. Compare selected events with browser trace reference.

---

## Phase 09B — Memory lab and suspected leaks

**Goal:** Provide real heap evidence without overclaiming leaks.

### Prompt

Implement lightweight heap usage already in monitor, optional allocation sampling and explicit deep snapshots with HeapProfiler supported operations. Distinguish JS heap vs whole process RSS/native memory; never infer OS-wide memory from JS heap. Optional OS process telemetry only for owned browser processes with reviewed resource/permission behavior.

- Capture snapshot chunks directly to file, progress and cancellation/cleanup; heavy memory mode warning, disk size limits, no automatic capture. Parse snapshots using documented versioned graph schema; validate node/edge indices, bounded memory, worker/process parser.
- Implement constructor groups, shallow size, retained-size/dominator analysis and retaining paths only after correctness validated with small known graphs. Detached DOM candidates evidence. Allocation sampling view with estimated sampled allocations. Preserve object IDs only within valid snapshot scope.
- Repeat journey (manual or structured controlled operations) from baseline to equivalent post-operation states, optional explicit GC for controlled investigation labeled as forced, compare repeated snapshots/object counts/retained sizes and variability. Distinguish cache/intentional state vs suspicious growth.
- Memory workspace with trend chart, snapshot comparison, virtualized object tree, paths and evidence; before/after groups; show suspected retention not automatic diagnosis. Never include raw heap in default exports; snapshots may include secrets.

### Acceptance

- Known leaking fixture and stable reference test show observed differences without declaring all growth leaks. Verify dominator/retained size against known directed graph or trusted reference; if algorithm incomplete, disable unsupported result, not guessed data.
- Real heap artifacts valid, bounded, cancellable; sensitive-content warning and delete controls. Snapshot import limits and malformed data tests pass. Heavy profile not concurrent with ordinary benchmark.

---

## Phase 09C — Code coverage, bundle and resource intelligence

**Goal:** Explain code/resource cost using evidence.

### Prompt

Implement separate coverage capture mode. Use Profiler.startPreciseCoverage/take/stop (script IDs/source retrieval as supported) and CSS rule usage tracking. Correctly compute unions and nested coverage counts; UTF-16/source offsets vs byte size handled explicitly—do not label code-unit length as transferred bytes. Attach journey/time/viewport; unexecuted in this scenario does not mean deletable. Record reset/navigation behavior.

- Source maps: opt-in local build metadata or authorized maps; handle missing/invalid maps, generated fallback, limit size, validate paths/URLs, avoid automatically fetching unrelated/remote data or accessing arbitrary local files. Preserve generated and original coordinates.
- Runtime bundle view: observed resource transfer/decoded/source size separately and coverage. Build-aware treemap from optional validated Webpack stats/Vite-Rollup metadata/esbuild metafile; no exact package attribution without usable build metadata/maps. Group chunks/modules and show missing mapping.
- DOM complexity: count elements, depth, largest sibling/subtrees from DOMSnapshot/page observations, virtualize tree and show isolated frame scope. Complexity signal, not causation.
- Image: intrinsic/rendered dimensions, format/type, transfer, responsive srcset/sizes, loading/priorities, LCP resource, estimated savings clearly labeled unless actual controlled conversion performed.
- Fonts: file count/size/format, preload/font-display and document.fonts status where supported, observable timing/shift evidence. Do not infer exact glyph/font use unless measured.
- Third parties: configurable first-party domain rules, registrable domain grouping, request count/bytes/CPU samples where attributable; dependencies and failures. Do not attribute all CPU to origin when unknown.
- Cache/compression: extend Phase 05 with repeated cold/warm resource differences, ETag/revalidation, actual encoding and transfer/decoded where reliably available, exceptions for sensitive resources. Controlled experiments Phase 10.
- Screens: coverage explorer with source viewer, bundle treemap, DOM subtree heatmap/tree, resource optimizer and third-party panel. Findings link to observations and retest, no destructive optimization.

### Acceptance

- Real fixture includes executed/unexecuted branches/CSS, known build metadata, responsive image/font/cache headers and nested DOM. Coverage range union tests handle nested/overlap, file encoding and navigation; bundle runtime vs build metadata distinction clear.
- Raw source code and maps only captured/imported with consent; export safe. Tree/table interactions responsive. Unknown attribution labeled; no suggestion to delete code solely from one run.

---

## Phase 10 — Journey automation and controlled experiments

**Goal:** Make repeatable user-flow measurement and controlled hypothesis testing useful.

### Prompt

Create structured, versioned scenario model with stable step IDs, action type, target/frame, Playwright locator candidates, safe arguments, timeouts, assertions and named measure intervals. Support navigate, click, fill (secret references), scroll, wait for visible/response/condition, assert, screenshot, start/stop measurement. Use robust locators (roles, labels, test IDs), avoid arbitrary fixed sleeps by default. Browser control and collectors owned by engine; no arbitrary user-supplied script execution by default.

- Recorder: capture intentional actions in managed browser and authorized frames; generate editable locator candidates; sensitive input values never recorded by default, secret variables explicitly linked. Show ambiguity/unrecordable events; allow manual correction.
- Replay: validate schema and secret references; fresh or explicitly persistent contexts, configure browser, attach instrumentation, run step-by-step, capture timing/assertion status, stop on error or policy, cancellation, cleanup. Playwright trace optional and labeled distinct from CDP performance trace; screenshots/DOM/network may contain secrets. Handle navigation, popup/frame, SPA state and flaky locators with useful failures.
- Support named segments for interactions; observed INP/long task evidence separate from full navigation. Add Lighthouse timespan/snapshot user flow when compatible and verified.
- Experiment Lab: one variable at a time (e.g. block selected authorized third-party resource, network rate, CPU, cache state, viewport). fresh controlled sessions; optional CDP Fetch/interception only inside owned context. Validate functionality with assertions; preserve intervention details; warn that blocking can change behavior. Alternate baseline/candidate repeated runs where possible; summarize variation and experimentally affected edge if data supports it.
- Automation screens: recorder toolbar, editable step list, locator/secret editor, test run results/logs, retry/cancel, timeline per step, comparison links. No background online monitoring or scheduled cloud tasks needed.

### Acceptance

- Build a real fixture login or dashboard journey with at least navigate, click, input/ref, assertion, named timing segment. Replay same journey repeatedly, capture actual metrics, report failures accurately; no plaintext password in logs/artifacts.
- Block one fixture external-like script safely and compare experiment with assertions and repeated metrics; do not claim causation where conditions diverge.
- Tests for invalid scenario, timeout, navigation, cancel, stale locator, redaction, secret absence and deterministic cleanup. No future automation beyond scope.

---

## Phase 11 — CLI, portable artifacts and professional export

**Goal:** Make Lagball shareable and usable headlessly without duplicating the engine.

### Prompt

Implement standalone Node CLI that imports engine/contracts/storage directly; no Electron requirement or background hosted service. Validate a versioned lagball.config.json (base URL/scenarios/device/collectors/runs/budgets/output/retention), flags override documented config. Proposed commands: init, record, audit, run, compare, budget check, report export. Include --help and machine-readable JSON option, error and progress channels appropriate for terminal, graceful SIGINT cleanup. Pin runtime and install instructions.

Standard exit codes: 0 success/budgets pass; 1 execution/config failure; 2 budget violation; 3 incomplete/invalid measurement. Define priority if multiple outcomes; never falsely mark incomplete measurement as pass. Headless runtime setup with no GUI. Optional example CI commands in documentation only; do not add actual GitHub workflow or publish unless authorized.

- Export report JSON, CSV observations, safe standalone HTML, printable PDF from trusted local template, HAR-compatible sanitized network where fields available, raw CPU/trace with explicit artifact selection. Include versions, config, methodology, observation vs estimate, evidence, results and incomplete flags. Do not generate invalid HAR fields to pretend completeness.
- Portable .lagball archive: manifest/schema/format versions, allowed entries and checksums, metrics/artifact references, annotations and findings, optional raw files after explicit review. Default sanitized metadata; exclude auth state, sensitive input/header/body/raw heap/screenshots unless explicit and safe. Import validates archive paths, entry count, decompressed/total sizes, checksums, schema, symlinks, duplicate paths and collision handling. No arbitrary extraction or unsafe execution; bounded parsing; transactional registration.
- Report workspace: choose export format/artifact selection, preview, progress/cancel, destination picker and clear privacy summary. Offline reports self-contained and accessible. Include practical reproduction instructions.
- Add export/import compatibility tests, migrations for older supported formats or descriptive refusal, CLI reproducibility fixtures, report visual checks, headless process cleanup.

### Acceptance

- CLI runs a real test without Electron, evaluates budgets and returns correct exit code on pass/fail/config/partial cases. Cancel cleanly. Same engine yields comparable metrics under same config, not necessarily identical noisy timings.
- Export and reopen reports and portable sanitized session. Test malicious/path traversal/oversized archives and invalid manifests; no unsafe extracted files. Report sensitive strings escaped and no known secrets in default output.
- Document CI invocation compatible with ordinary runners; no remote publishing/setup performed.

---

## Phase 12 — Hardening, benchmarks and desktop distribution

**Goal:** Deliver a tested installable application, with explicit platform support status.

### Prompt

This phase has two gates. At the MVP checkpoint after Phase 08, focus on core Linux functionality; after Phase 11, complete the broader V1 gate. Do not claim advanced features exist at MVP checkpoint.

#### A. Quality and resource management

- Review security: sandbox, contextIsolation, renderer Node disabled, CSP, IPC sender/args, browser sandbox, local debug transport, credential scope, import/export/path/HTML safety, dependency security and licenses. Use targeted adversarial fixtures, no testing unauthorized websites.
- Realistic fault cases: missing browser, system deps, install rejected, CDP disconnect, target crash, Lighthouse error, cancellation, corrupted file, disk full/quota, database recovery, engine shutdown, interrupted export. Ensure cleanup, no stuck state, meaningful actionable errors. Database backups use safe SQLite mechanism; no copying active WAL inconsistently.
- Implement storage usage panel, quota/retention, delete/export confirmation, cleanup abandoned temps, migrate old supported versions, preserve user data and warn before destructive actions. Configure limits (one heavy session, ~60s standard default, ~5GB warning initially), capture quality indicators and diagnostics.
- Benchmarks: measured UI startup, browser startup, stream delay, controlled monitoring overhead, range query, 100MB/500k-event trace processing, 10k requests, peak memory, repeated launch cleanup. Track machine/browser/source/fixture/iterations/variance; document deviations from target and remaining bottlenecks. Large fixture/generated stress inputs are labeled. Prefer focused optimizations, optional Perfetto/Rust only if proof warrants.
- Run full supported milestone validation (type checks, unit/integration/E2E/performance/packaging tests as applicable), record exact commands and results, not merely package scripts discovered. Critical/high defects and missing required acceptance block release. Accessibility focus, zoom, reduced motion, high-density and common laptop layout checks. Keep report of unverified platforms.

#### B. Distribution

- Electron Forge Linux .deb for Ubuntu x64 first. Validate installed launch, runtime path/ASAR/native SQLite packaging, browser binaries and system dependencies, user-data permissions, upgrades and uninstall behavior. Do not bundle browser variants unnecessarily; approved first-run runtime download and compatibility check. Browser redistribution terms reviewed if bundled.
- Windows later: supported installer from Forge maker, x64 smoke tests on actual Windows or approved runner/VM, paths/spaces, process termination, native modules and antivirus/signing behavior. macOS later: DMG/ZIP, Apple Silicon/Intel only when tested; secure signing/notarization for public distribution when approved. No claim of cross-platform validation based on Linux build alone.
- No mandatory paid signing, cloud hosting, subscription or updates service. If unsigned installer, transparently document OS trust friction and alternatives without asking users to bypass security checks. Do not purchase certificates, publish or configure remote auto-updates without approval.
- Prepare local README, license inventory, required notices, SECURITY/CONTRIBUTING, use cases, architecture, tested install steps, known limitations, actual benchmark docs, screenshots captured from working app using real fixtures, release notes and changelog. Apache-2.0 proposed pending owner/license review. No real credentials or customer data in fixtures.
- Create CLI/install packages only for validated targets; keep checksums and build instructions. Release public repository only after owner's explicit request; no GitHub creation/push/remote CI now.

### Acceptance

- MVP checkpoint: Linux package installs/launches, project/browser/record/network/CPU/audit/comparison/budgets/basic reports work; real fixture and measured benchmark report; no known critical security issue or fake results.
- V1: advanced supported capabilities and CLI work; portable archive and safe report tests pass; platform-specific package smoke tests on each advertised platform. Unavailable OS builds marked unverified/not supported. Release artifacts and docs distinguish planned vs shipped features. Owner approval required to publish.

---

## Phase 13 — Experimental enhancements (optional, explicit approval only)

**Goal:** Explore high-value extensions only after the core product is reliable.

### Prompt

Do not automatically implement these. Select a single research item, define feasibility spike, evidence, consent/security needs, benchmark and fallback. Record go/no-go decision before promoting to product.

- Optional AI diagnosis: deterministic findings first; disabled by default. Allow user-approved minimal/redacted selected evidence and optional source snippets, clearly identify provider and data sent, no made-up metrics or causal certainty. Offline functionality must remain identical without API key. Do not implement or buy an AI provider unless user requests.
- Real Android/device capture: explicit device authorization, ADB subject to platform behavior, version/capability detection, measured actual hardware vs emulation, no bypass.
- Browser extension: explicit debugger permissions and domain restrictions; distinguish extension capture scope vs full desktop CDP, no silently reading user's browsing or secrets. Native messaging if necessary, secured local transport.
- Perfetto processor integration: evaluate supported JSON/protobuf formats and native binaries, benchmark parsing accuracy/memory/speed; preserve Lagball data contract; original visual UX.
- Rust/native acceleration: only move demonstrated bottlenecks, compare cost/benefit/packaging, test parity and fallback.
- Framework markers: explicit instrumentation for React/Next.js component/hydration profiling only if app makes markers/instrumentation available and authorized; no generic precise claim.
- Optional field monitoring: opt-in site instrumentation and collector requires different privacy/retention and infrastructure decisions; not part of local-first V1.
- Additional browser engines, WebGL/WebGPU rendering or OS process telemetry: separate compatibility and measurement scope; no promises of CDP-equivalent feature parity.

### Acceptance

- Feasibility report and prototype on real controlled data, measured overhead/compatibility, documented limitations. User approves before changing stable architecture.

---

## Capability/accuracy checklist

Use this checklist repeatedly when reviewing phase completion.

| Capability | Primary mechanism | Honest boundary |
| --- | --- | --- |
| Web Vitals, navigation, resource timing | In-page browser APIs/web-vitals | Local lab, cross-origin/frame limits, provisional metrics |
| Long tasks, frame cadence | PerformanceObserver/rAF + tracing | Frame callback cadence is not physical frame count |
| Full network lifecycle | CDP Network | Unavailable timing/size fields, redirects and cache need explicit states |
| CPU flame visualization | CDP Profiler + processing | Sampling estimate, function identity can change |
| Main thread, rendering | CDP Tracing | Categories/version-dependent, clock alignment uncertain |
| Heap and allocations | CDP HeapProfiler | JS heap scope, suspected leak only |
| JS/CSS coverage | CDP Profiler/CSS | Scenario/time-specific; coverage offsets not transfer bytes |
| Bundle composition | CDP runtime + user-provided build metadata/maps | Exact package composition not guaranteed |
| Throttling/device | CDP Emulation/Network + Playwright | Desktop emulation is not physical mobile |
| Audits | Node Lighthouse/axe-core | Estimated vs observed, manual a11y needed |
| Automation | Playwright local engine | Authorized contexts, replay/assertion failures matter |
| History/comparisons | SQLite + artifact store + engine | Configuration comparability and measurement variability |
| Files/CLI/packaging | Local native runtime | No hosted backend required; only claim tested OS support |
| Backend DB/React source diagnosis | App/backend-specific instrumentation | Not reliably available from generic page data |
| AI diagnosis | Optional interpretation | Evidence only; no fabricated measurements |

## Success metrics and realistic scheduling

The proposed benchmarks are in the master file. Every phase must record what was actually tested, the exact environment and any unmet criteria. Indicative work allocation: proof-of-concept 40–80 focused hours; useful portfolio demo 180–320; production-oriented MVP 450–750; broader V1 850–1,400; advanced maturation 1,500+. At 15 focused hours/week, MVP roughly 30–50 work weeks before interruptions. AI assistants can accelerate implementation, but browser correctness and real tests still require time. Re-estimate after Phase 00. Open-source core and existing local hardware have no mandatory hosting cost; optional signing/runners/devices/domain may cost money. No purchases without approval.

## Final owner-facing phase template

Use this at the end of every phase:

- **What changed:** concrete modules and user-facing workflows.
- **What works with real measurements:** evidence source, target fixture and reproducible command.
- **Test results:** exact relevant commands/results; anything not run.
- **Limits/security:** unsupported scenarios, overhead, privacy and known defects.
- **Status:** awaiting owner approval, changes required or blocked.
- **Next:** name only the next intended numbered phase, do not begin it until approved.

No application code was created when these planning files were prepared.
