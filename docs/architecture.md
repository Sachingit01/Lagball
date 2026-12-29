# Architecture

```text
renderer (React, sandboxed, no Node) -> preload (typed bridge) -> main (window, IPC checks)
  -> engine utility process -> packages -> Chrome over a pipe, SQLite, artifact files
command line tool -> the same engine package, in its own Node process
```

| Package | Responsibility |
| --- | --- |
| `contracts` | Zod schemas for commands, events, sessions, metrics, scenarios. Both sides of IPC validate with them |
| `storage` | SQLite repositories, append-only migrations, artifact files with checksums, folder lock |
| `browser-manager` | One sandboxed Chrome per recording, emulation, teardown |
| `collectors` | Network, telemetry, trace, CPU, coverage, heap, screenshots and page resources from CDP |
| `debugger` | The debug browser: document, styles, scripts, console, storage and live requests of one open page, in memory only |
| `automation` | Journey runner, action capture, secrets and masking |
| `trace-engine` | Pure parsers and queries for traces, CPU profiles, frames and heap snapshots |
| `analysis` | Pure logic: findings, statistics, comparison, budgets, coverage, bundles, first and third party |
| `lighthouse-runner` | Lighthouse and axe in a separate browser |
| `reports` | HTML, PDF, CSV, HAR and the `.lagball` archive |
| `engine` | Orchestrates the above: recorder, repeated runs, history, sharing, maintenance |

- One heavy job at a time, and the debug browser counts as one. A recording is always brought to completed, failed or cancelled; after a crash of the
  engine the next start marks what was running as failed and keeps the data saved until then.
- The database holds what is listed and compared. Large raw data are files per session, read on demand and
  queried by range, so the renderer never receives a whole trace.
- Every metric carries its basis (measured or modelled), and every session its conditions. A comparison of sessions
  with different conditions gives no verdict, except for the one setting an experiment changed on purpose.

Decisions: [docs/adr](adr/). User interface rules: [ui-guidelines.md](ui-guidelines.md).
