# PULSE

Local-first desktop web performance workstation: record a page in real Chrome, inspect network, CPU, rendering,
memory and coverage, repeat it as a journey, compare releases, check budgets and export reports.
No server and no account. Nothing is uploaded.

Tested platform: Ubuntu x64 with Google Chrome 159. Windows and macOS are not tested and not supported.
License: [Apache-2.0](LICENSE). Third-party software: [notices](THIRD-PARTY-NOTICES.md).

![Comparison of an experiment on a labeled test fixture](docs/screenshots/compare.png)

## Install and run

| Goal | Command |
| --- | --- |
| Install dependencies (Node 24, pnpm 11.9, Google Chrome) | `pnpm install` |
| Start from source | `pnpm dev` |
| Build the app | `pnpm package`, then `apps/desktop/out/PULSE-linux-x64/pulse` |
| Build the Debian package | `pnpm package && pnpm deb`, result in `dist/` with `SHA256SUMS` |
| Install that package | `sudo apt install ./dist/pulse-workstation_0.1.0_amd64.deb`, then `pulse-workstation` |
| Remove it (recordings stay in `~/.config/PULSE`) | `sudo apt remove pulse-workstation` |
| Build the command line tool | `pnpm build:cli`, then `node apps/cli/dist/pulse.mjs --help` |

The package is not signed.

## First recording

1. Projects: create a project and an environment with the base URL of a site you are authorized to test.
2. Recording setup: choose device, network, CPU slowdown and capture mode. Press Record, use the page, press Stop.
3. Read Findings, Network, Timeline and the other panels. Select a time range to see all evidence for it.
4. Experiments: repeat the recording, or change one setting and compare both sides.
5. Budgets and Reports: set limits, export HTML, PDF, JSON, CSV, HAR or a `.pulse` archive.

More: [use cases](docs/use-cases.md), [command line](docs/cli.md), [architecture](docs/architecture.md),
[limitations](docs/limitations.md), [benchmarks](docs/benchmarks.md), [security](SECURITY.md).

## Development

| Command | What it does |
| --- | --- |
| `pnpm test` | Unit tests, real-Chrome engine tests and command line tests |
| `pnpm typecheck` / `pnpm lint` | TypeScript and Biome. Tests are checked with `node_modules/.bin/tsc -p tests` |
| `pnpm e2e` | Drives the packaged app and the package (run `pnpm package && pnpm deb` first) |
| `pnpm bench` | Measurements on generated stress data (needs `pnpm package`) |
| `pnpm notices` | Regenerates `THIRD-PARTY-NOTICES.md` |

`PULSE_SITE_URL=https://... pnpm bench tests/site.perf.ts` records a site you are authorized to test.
`PULSE_SCREENSHOTS=$PWD/docs/screenshots pnpm e2e` refreshes the screenshots from the running app.

## Data

Stored in `~/.config/PULSE/data`. "Change data folder" in the command palette (Ctrl+K) picks another one;
existing data is not moved. `PULSE_DATA_DIR` overrides the user data folder. One PULSE at a time can use a folder.
Artifacts (traces, profiles, heap snapshots, screenshots, raw Lighthouse reports) are not redacted: treat them as
sensitive. Settings and storage shows the disk usage, deletes old sessions and backs up the database.

## Troubleshooting

- "Could not launch Chrome": install Google Chrome stable. PULSE does not download a browser.
- Chrome or Electron fails to start with a sandbox error: on Ubuntu, unprivileged user namespaces are
  restricted by AppArmor. Do not disable the sandbox. The Debian package installs the setuid `chrome-sandbox`
  helper for this; from source, use an AppArmor profile or that helper as Electron documents.
- "Another PULSE is already using this data folder": close the other window or command line run.
- "The database is damaged": move the named file away and copy the newest file of `data/backups` to its place.
- `pnpm install` appears to hang without a terminal: it is waiting at a prompt. Run `CI=true pnpm install`.
