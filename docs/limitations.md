# Known limitations

- **Platforms:** tested on Ubuntu x64, and only automatically on hosted GitHub machines with
  Windows Server 2025 x64, macOS 15 Apple silicon and macOS 15 Intel. Nobody has used the Windows and macOS apps by hand
  yet. Windows 10 and 11, Windows on ARM and other macOS versions were not tested.
- **Installers:** none is signed, so Windows and macOS warn before the first start, and there is no automatic update.
  These warnings were not tested. The Debian package was installed, started and removed with `apt` on Ubuntu 24.04.
  On Windows, removing Lagball while it is still ending can leave files.
- **Timing on busy computers:** other programs change measured times. On the hosted machines, the CPU profile put
  between 134 and 266 ms on a function that runs for 200 ms.
- **Browser:** no managed browser download, no other browser engines, no custom browser path.
- **Scope of capture:** the main page is instrumented. Workers and cross-origin frames in other processes are listed
  but their CPU, coverage and heap are not recorded. Rendering and CPU views show the renderer's main thread.
- **Lab data:** all values come from one computer. Emulated devices and networks are not real ones. INP exists only
  when somebody or a journey interacts with the page.
- **Accuracy:** frame, layout and retained-size values were checked against fixtures with known defects and small known
  graphs, not value by value against Chrome DevTools.
- **Lighthouse:** page load audits only. No timespan or snapshot mode, and no audits behind a login.
- **Memory:** snapshots are limited to 256 MB, and refused while secrets are set, because a heap can contain them.
  Suspected leaks are constructors that grew between all of at least three snapshots. That is a hint, not a proof.
- **Caching advice:** reads response headers. It does not measure a repeat visit.
- **Debug browser:** covers the first page only: no workers, frames in other processes or popups. Page dialogs are
  dismissed automatically. Response bodies are cut at 1 MB and lost after a navigation, which Chrome decides. Scripts
  cannot be edited or reformatted, lines beyond 2,000 characters are cut, getters are not run, and source maps with
  sections are not supported. The overlays that Chrome draws were switched on and off
  in tests, but only looking at the page shows that Chrome draws them.
- **Coverage:** code that did not run in one recording may still be needed. Source maps and build statistics are only
  read from files you pick.
- **Secrets:** kept in memory, so they must be entered again after a restart. Values are masked where Lagball stores
  text, but the page itself may show them in a screenshot.
- **Archives:** heap snapshots, captured source text and the browser profile are never exported.
- **Rename from PULSE:** the app keeps using the `PULSE` data folder, checked on Linux only. Moving from an installed
  PULSE to Lagball was not tested with real installers on any system. The command line tool does not read
  `pulse.config.json` or `PULSE_*` variables any more.
- **Backup:** covers the database, not the recorded files.
- **Not built:** AI diagnosis, real devices, browser extension, field monitoring (Phase 13, needs separate approval).
