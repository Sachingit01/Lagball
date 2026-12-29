# ADR 0003: Decisions in Phases 08 to 12

Status: accepted with the approval of Phases 08 to 12. Date: 2026-12-28.

| Topic | Built | Reason | Cost to change |
| --- | --- | --- | --- |
| Debian package | `scripts/deb.mjs` with `dpkg-deb` instead of the Forge maker | The maker needs `fakeroot`, which is not installed | Low |
| `.lagball` archive | Compressed JSON with checksums, not ZIP | Nothing is unpacked to disk, so no path or symlink attacks, and no new dependency | Medium: format version |
| Secrets | Memory only, at least 4 characters | No key store integration. Masking shorter values would damage unrelated text | Medium |
| Heap snapshots | Parsed in the engine process, 256 MB limit, refused while secrets are set | Measured fast enough. A heap can contain the secrets | Medium |
| Lighthouse | Page load audits only | Journeys already measure interactions. User flows need a second browser driver on the same page | Medium |
| Verdicts | At least 3 runs per side, and beyond both a practical threshold and twice the typical deviation | Avoids verdicts from noise. It is a rule, not a significance test | Low |
| Command line | Built file inside the repository | Publishing needs owner approval | Low |
| Folder lock | SQLite exclusive lock on `engine.lock` | Two engines would mark each other's sessions as interrupted. Released by the system after a crash | Low |
| Close buttons in tabs | Replaced by a command in the palette | A button inside a tab is not reachable by keyboard | Low |
| License | Apache-2.0 | Owner decision | High once published |
| Phase 13 | Not started | The plan asks for explicit approval of each item | n/a |
