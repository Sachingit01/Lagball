# Changelog

## 0.2.0 (2026-12-29)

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
