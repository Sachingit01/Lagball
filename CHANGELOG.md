# Changelog

## 0.3.0 (2026-12-29)

PULSE is now called **Lagball**, with a new logo. The app keeps using the recordings and settings of PULSE.

Changes to note when you come from 0.2.0:

- Linux: the Debian package is `lagball` and replaces `pulse-workstation`.
- Windows and macOS: Lagball installs as a new app. Uninstall PULSE afterwards.
- Command line: `lagball` replaces `pulse`. The config file is `lagball.config.json`, the default data folder
  `.lagball` (set `dataDir` to `.pulse` to keep old data), the report format `lagball`, and variables start with
  `LAGBALL_`.
- Archives are written as `.lagball`. Old `.lagball` archives still open.

Also new: an animated tour, "Fix with AI" prompts for findings, request details in tabs, a redesigned website.

A debug browser joins the recordings: one open page to look into. Nothing in it is stored or counted as a measurement.

- Elements: document tree, search, matching rules, live CSS and HTML editing, computed styles, listeners.
- Console: messages, errors and warnings, and JavaScript run in the page or in a paused function.
- Sources: scripts, original files of source maps, breakpoints with conditions, stepping, call stack, variables.
- Application: cookies, local and session storage, IndexedDB, cache storage, service workers.
- Network: live requests with all headers and content. For recordings too: what the headers mean for a repeat visit.
- Conditions of the open page: device, network, processor, color scheme, vision, print, and overlays drawn by Chrome.
- Audits: throttling method and own values, largest estimated savings first, affected files and elements.
- Memory: suspected leaks, from constructors that grow between at least three snapshots.

## 0.2.0 (2026-12-28)

Redesigned interface. No feature was removed. The project also gets a website with documentation (`website/`).

- One navigation: a grouped sidebar with icons that narrows to icons (Ctrl+B). Tabs are hidden until you turn them on
  to arrange panels by dragging.
- A toolbar with the project, environment, the Record button, and the session only where a view shows one.
- "Split" shows a second view beside the current one. The evidence inspector appears with the first selection.
- Shorter forms: rare recording settings are under Advanced, and new project forms open on request.
- New colours, themed dropdowns, loading and empty states, and arrow keys in the sidebar and command palette.

## 0.1.1 (2026-12-28)

Installers for Windows x64, macOS on Apple silicon and macOS on Intel. Fixes found by testing there:

- Page events are placed exactly on the recording clock. A busy page used to shift them.
- A page that crashes while loading is reported as crashed, not as a navigation error.
- A recording can be read while it is saved or deleted.
- Budgets, sessions and scenarios created within the same millisecond keep their order.
- Screenshots taken before the device size was applied are left out.
- A damaged database file is released, so it can be moved away on Windows.

## 0.1.0 (2026-12-28)

First version, for Ubuntu x64 with Google Chrome.

- Recording in isolated Chrome with device, network, CPU, cache and locale settings.
- Web Vitals, network waterfall, timeline, CPU profile, Lighthouse and axe audits, findings with evidence.
- Rendering lab with slow frames and layout shifts, memory lab with heap snapshots, coverage and resource views.
- Journeys with action capture and secrets, repeated runs, experiments that change one setting.
- Session history, comparison with medians and practical thresholds, budgets.
- Reports as HTML, PDF, JSON, CSV and HAR, and the `.pulse` archive for exchange.
- Licensed under Apache-2.0.
- Command line tool with exit codes for CI. Debian package.

See `docs/limitations.md` for what is missing or untested.
