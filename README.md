# PULSE

**Find out why your website is slow, and prove that your fix made it faster.**

PULSE is a desktop app that records your page in real Google Chrome, shows what slows it down, and compares
before and after. It runs on your computer: no account, no server, nothing uploaded.

![PULSE listing problems found in a recording of a test page](docs/screenshots/findings.png)

| You ask | PULSE shows |
| --- | --- |
| What is wrong with this page? | Findings with evidence, a suggested fix and how to retest |
| Why does it load slowly? | Web Vitals, network waterfall, timeline, CPU profile, Lighthouse and accessibility audits |
| Why does it stutter, jump or grow in memory? | Slow frames, layout shifts, heap snapshots, unused code |
| Did the new release get worse? | Repeated runs, median comparison and performance budgets |
| How do I share it? | HTML, PDF, JSON, CSV and HAR reports |

**How it works:** add your site's address → press **Record** and use the page → read **Findings**.

Made for web developers and testers. Test only sites you are allowed to test.

## Get it

| System | Status |
| --- | --- |
| Ubuntu (x64) | [Download the `.deb`](https://github.com/Sachingit01/Pulse/releases) and run `sudo apt install ./pulse-workstation_0.1.0_amd64.deb` |
| Windows (x64), macOS (Apple silicon and Intel) | Installers are built and tested, download follows with the next release |

You also need Google Chrome installed. The package is not signed.

[Use cases](docs/use-cases.md) · [Command line](docs/cli.md) · [Limitations](docs/limitations.md) ·
[Security](SECURITY.md) · [Architecture](docs/architecture.md) · [Benchmarks](docs/benchmarks.md) ·
License: [Apache-2.0](LICENSE) ([third-party notices](THIRD-PARTY-NOTICES.md))

---

<details>
<summary><strong>Build from source</strong></summary>

Needs Node 24, pnpm 11.9 and Google Chrome.

| Goal | Command |
| --- | --- |
| Install dependencies | `pnpm install` |
| Start from source | `pnpm dev` |
| Build the app | `pnpm package`, then start it from `apps/desktop/out/PULSE-<system>-<processor>` |
| Build the Debian package | `pnpm package && pnpm deb`, result in `dist/` with `SHA256SUMS` |
| Build the Windows installer, on Windows | `pnpm package && pnpm setup:windows`, result in `apps/desktop/out/make` |
| Build the macOS disk image, on a Mac | `pnpm package && pnpm dmg`, result in `dist/` |
| Build the command line tool | `pnpm build:cli`, then `node apps/cli/dist/pulse.mjs --help` |
| Unit, engine and command line tests | `pnpm test` |
| TypeScript and lint | `pnpm typecheck`, `pnpm lint`. Tests are checked with `node_modules/.bin/tsc -p tests` |
| Packaged app tests | `pnpm e2e` (build the app and the installer of your system first) |
| Measurements on generated data | `pnpm bench` (needs `pnpm package`) |
| Regenerate third-party notices | `pnpm notices` |

`PULSE_SITE_URL=https://... pnpm bench tests/site.perf.ts` records a site you are authorized to test.
`PULSE_SCREENSHOTS=$PWD/docs/screenshots pnpm e2e` refreshes the screenshots from the running app.

</details>

<details>
<summary><strong>Your data</strong></summary>

Stored in `~/.config/PULSE/data` on Linux, `%APPDATA%\PULSE\data` on Windows and
`~/Library/Application Support/PULSE/data` on macOS. "Change data folder" in the command palette (Ctrl+K) picks another one;
existing data is not moved. `PULSE_DATA_DIR` overrides the user data folder. One PULSE at a time can use a folder.
Traces, profiles, heap snapshots, screenshots and raw Lighthouse reports are not redacted: treat them as sensitive.
Settings and storage shows the disk usage, deletes old sessions and backs up the database.
`sudo apt remove pulse-workstation` removes the app and keeps your recordings.

</details>

<details>
<summary><strong>Troubleshooting</strong></summary>

- "Could not launch Chrome": install Google Chrome stable. PULSE does not download a browser.
- Chrome or Electron fails to start with a sandbox error: on Ubuntu, unprivileged user namespaces are
  restricted by AppArmor. Do not disable the sandbox. The Debian package installs the setuid `chrome-sandbox`
  helper for this; from source, use an AppArmor profile or that helper as Electron documents.
- "Another PULSE is already using this data folder": close the other window or command line run.
- "The database is damaged": move the named file away and copy the newest file of `data/backups` to its place.
- `pnpm install` appears to hang without a terminal: it is waiting at a prompt. Run `CI=true pnpm install`.

</details>
