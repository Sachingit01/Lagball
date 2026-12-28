# ADR 0004: Windows and macOS

Status: accepted, requested by the owner. Date: 2026-12-28.

| Topic | Built | Reason | Cost to change |
| --- | --- | --- | --- |
| Windows installer | Squirrel through the Electron Forge maker, for the current user | Forge supports it directly, and no administrator rights are needed | Medium: installed copies need a path to the new format |
| macOS installer | `scripts/dmg.mjs` with the system tool `hdiutil` | No further dependency | Low |
| macOS processors | One disk image for each | Smaller downloads than a universal app | Low |
| Signing | None. macOS gets a local signature without identity, which Apple silicon requires | Certificates cost money and need the owner's identity | Low |
| Where they are built | GitHub Actions, started by hand | Each installer needs its own system. The runs use paid minutes in a private repository | Low |
| Ctrl+C of the command line tool | Not tested on Windows | A test cannot send that signal to another process there | Low |
| Timing tests | Two tests repeat up to twice, engine tests run one file at a time on GitHub | Hosted machines pause programs. A real defect fails every attempt | Low |
