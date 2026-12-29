<img src="brand/icon.svg" alt="Lagball logo" width="96">

# Lagball

Lagball was called PULSE up to version 0.2.0.

**Find out why your website is slow, and prove that your fix made it faster.**

**[Website and documentation](https://pulse-sage-speed.vercel.app)** (temporary address)

## What is Lagball?

Lagball is a desktop app for Windows, macOS and Linux that tests how fast and smooth a website is. It opens your page in
real Google Chrome, records what happens while it loads and while you use it, and explains what slows it down.
After you change something, it records again and shows whether the change helped.

It runs on your computer: no account, no server, and no recording is uploaded.

![Lagball listing problems found in a recording of a test page](docs/screenshots/findings.png)

*Lagball showing what it found on a test page.*

| You ask | Lagball shows |
| --- | --- |
| What is wrong with this page? | Findings with evidence, a suggested fix and how to retest |
| Why does it load slowly? | Web Vitals, network waterfall, timeline, CPU profile, Lighthouse and accessibility audits |
| Why does it stutter, jump or grow in memory? | Slow frames, layout shifts, heap snapshots, unused code |
| What is the page doing right now? | Elements, console, sources with breakpoints, storage and live requests |
| Did the new release get worse? | Repeated runs, median comparison and performance budgets |
| How do I fix it? | A copyable prompt per problem for your coding assistant |
| How do I share it? | HTML, PDF, JSON, CSV and HAR reports |

**How it works:** add your site's address → press **Record** and use the page → read **Findings**.

## Why is it useful?

- **Developers** see which script, image or request causes a problem, with the evidence next to it.
- **Testers and teams** compare releases with several runs each, so one lucky or unlucky run does not decide.
- **Agencies and freelancers** can hand over a before and after report as PDF or HTML.
- **Unfinished sites** can be tested before they go online, for example `http://localhost:3000`.

Examples: [use cases](docs/use-cases.md). Test only sites you are allowed to test.

## How is it different?

Good free tools exist, and Lagball uses Lighthouse itself. What it adds is one place for the whole way from "it is slow"
to "the fix worked".

| Tool | Made for | What Lagball does differently |
| --- | --- | --- |
| [Chrome DevTools Performance](https://developer.chrome.com/docs/devtools/performance/overview) | Recording and analyzing CPU profiles in the browser | Keeps a history of recordings, repeats runs, and compares groups of them by their median. Its own debugging views cover less: see [limitations](docs/limitations.md) |
| [Lighthouse](https://developer.chrome.com/docs/lighthouse/overview) | Auditing a URL and creating a report | Includes that audit, and also records clicks, journeys, memory and rendering |
| [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci/blob/main/docs/getting-started.md) | Running Lighthouse on every commit and failing the build | Adds a desktop app to look into the cause. Its command line tool also has exit codes for builds |
| [PageSpeed Insights](https://developers.google.com/speed/docs/insights/v5/about) | Lab data from Google's servers, plus data from real Chrome users | Tests on your own computer. It has **no** data from real users |

**Use another tool when** you need data from real visitors, other browsers than Chrome, or monitoring around the clock.
Lagball does not do that: see [limitations](docs/limitations.md).

## Install

You need [Google Chrome](https://www.google.com/chrome/). Download the file for your computer from the
[release page](https://github.com/Sachingit01/Lagball/releases/latest).

The installers are not signed, so Windows and macOS warn you the first time. The steps past that warning are the usual
ones for unsigned apps; we have not tried them by hand yet.

### Windows (x64)

1. Download `lagball_0.3.0_x64-setup.exe`.
2. Open the file. If Windows shows "Windows protected your PC", choose **More info**, then **Run anyway**.
3. Open **Lagball** from the Start menu. No administrator rights are needed.

To remove it: **Settings > Apps > Installed apps**, then uninstall Lagball.

### macOS

1. Check your processor: **Apple menu > About This Mac**.
   - Apple M1 or later: download `lagball_0.3.0_arm64.dmg`.
   - Intel: download `lagball_0.3.0_x64.dmg`.
2. Open the file and drag **Lagball** to **Applications**.
3. Open Lagball from Applications. macOS blocks it the first time.
4. Go to **System Settings > Privacy & Security** and choose **Open Anyway**.

To remove it: move Lagball from Applications to the Trash.

### Ubuntu (x64)

1. Download `lagball_0.3.0_amd64.deb`.
2. Open a terminal in the download folder and run:

   ```sh
   sudo apt install ./lagball_0.3.0_amd64.deb
   ```

3. Open **Lagball** from the app menu, or run `lagball`.

To remove it: `sudo apt remove lagball`.

Removing Lagball on any system keeps your recordings.

## Is it tested?

Version 0.2.0 passed on GitHub Actions on 2026-12-28. Automated tests installed Lagball from each installer (on macOS:
copied it from the disk image), started it, stored a project and found it again. On Windows and macOS they then used
the app itself: recording, audits, comparison and reports.

| System | Installer and app tests | Engine and command line tests | Run |
| --- | --- | --- | --- |
| Windows Server 2025 (x64) | ✅ 15 passed, 4 skipped | ✅ 117 passed, 1 skipped | [Installers](https://github.com/Sachingit01/Lagball/actions/runs/52372886535) |
| macOS 15 (Apple silicon) | ✅ 15 passed, 4 skipped | ✅ 118 passed | [Installers](https://github.com/Sachingit01/Lagball/actions/runs/52372886535) |
| macOS 15 (Intel) | ✅ 15 passed, 4 skipped | ✅ 118 passed | [Installers](https://github.com/Sachingit01/Lagball/actions/runs/52372886535) |
| Ubuntu 24.04 (x64) | ✅ Installed, started and removed with `apt` | Not run on GitHub. ✅ 118 passed on a developer's Linux computer | [Release draft](https://github.com/Sachingit01/Lagball/actions/runs/52374682385) |

The skipped engine test stops the command line tool with Ctrl+C, which a test cannot send on Windows. Nobody has tried the
Windows and macOS apps by hand yet.

[Website source](website/README.md) · [Command line](docs/cli.md) · [Limitations](docs/limitations.md) ·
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
| Build the app | `pnpm package`, then start it from `apps/desktop/out/Lagball-<system>-<processor>` |
| Build the Debian package | `pnpm package && pnpm deb`, result in `dist/` with `SHA256SUMS` |
| Build the Windows installer, on Windows | `pnpm package && pnpm setup:windows`, result in `apps/desktop/out/make` |
| Build the macOS disk image, on a Mac | `pnpm package && pnpm dmg`, result in `dist/` |
| Build the command line tool | `pnpm build:cli`, then `node apps/cli/dist/lagball.mjs --help` |
| Unit, engine and command line tests | `pnpm test` |
| TypeScript and lint | `pnpm typecheck`, `pnpm lint`. Tests are checked with `node_modules/.bin/tsc -p tests` |
| Packaged app tests | `pnpm e2e` (build the app and the installer of your system first) |
| Measurements on generated data | `pnpm bench` (needs `pnpm package`) |
| Regenerate third-party notices | `pnpm notices` |

`LAGBALL_SITE_URL=https://... pnpm bench tests/site.perf.ts` records a site you are authorized to test.
`LAGBALL_SCREENSHOTS=$PWD/docs/screenshots pnpm e2e` refreshes the screenshots from the running app.

</details>

<details>
<summary><strong>Your data</strong></summary>

Stored in `~/.config/Lagball/data` on Linux, `%APPDATA%\Lagball\data` on Windows and
`~/Library/Application Support/Lagball/data` on macOS. "Change data folder" in the command palette (Ctrl+K) picks another one;
existing data is not moved. `LAGBALL_DATA_DIR` overrides the user data folder. One Lagball at a time can use a folder.
Traces, profiles, heap snapshots, screenshots and raw Lighthouse reports are not redacted: treat them as sensitive.
Settings and storage shows the disk usage, deletes old sessions and backs up the database.
To remove the app and keep your recordings: `sudo apt remove lagball` on Ubuntu, "Installed apps" in the
Windows settings, or move Lagball from Applications to the Trash on a Mac.

</details>

<details>
<summary><strong>Troubleshooting</strong></summary>

- "Could not launch Chrome": install Google Chrome stable. Lagball does not download a browser.
- Chrome or Electron fails to start with a sandbox error: on Ubuntu, unprivileged user namespaces are
  restricted by AppArmor. Do not disable the sandbox. The Debian package installs the setuid `chrome-sandbox`
  helper for this; from source, use an AppArmor profile or that helper as Electron documents.
- "Another Lagball is already using this data folder": close the other window or command line run.
- "The database is damaged": move the named file away and copy the newest file of `data/backups` to its place.
- `pnpm install` appears to hang without a terminal: it is waiting at a prompt. Run `CI=true pnpm install`.

</details>
