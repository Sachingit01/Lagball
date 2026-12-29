# Known limitations

- **Platforms:** tested on Ubuntu x64, and only automatically on hosted GitHub machines with
  Windows Server 2025 x64, macOS 15 Apple silicon and macOS 15 Intel. Nobody has used the Windows and macOS apps by hand
  yet. Windows 10 and 11, Windows on ARM and other macOS versions were not tested.
- **Installers:** none is signed, so Windows and macOS warn before the first start, and there is no automatic update.
  These warnings were not tested. Windows 11 with Smart App Control on refuses to install 0.2.0. The Debian package was
  installed, started and removed with `apt` on Ubuntu 24.04. On Windows, removing PULSE while it is still ending can leave files.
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
  PULSE shows growth and what keeps an object alive. It does not decide that something is a leak.
- **Coverage:** code that did not run in one recording may still be needed. Source maps and build statistics are only
  read from files you pick.
- **Secrets:** kept in memory, so they must be entered again after a restart. Values are masked where PULSE stores
  text, but the page itself may show them in a screenshot.
- **Archives:** heap snapshots, captured source text and the browser profile are never exported.
- **Backup:** covers the database, not the recorded files.
- **Not built:** AI diagnosis, real devices, browser extension, field monitoring (Phase 13, needs separate approval).
