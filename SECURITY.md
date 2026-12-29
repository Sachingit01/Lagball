# Security

Lagball opens web pages you choose and stores what it records on your computer. Test only sites you are authorized to test.

**Boundaries**

- The interface runs sandboxed with context isolation, without Node, with a strict Content-Security-Policy, without
  navigation, new windows or permissions. The main process checks the sender, and every command is validated.
- Recorded pages run in a separate Chrome with its sandbox on, a Lagball-owned profile, and a pipe instead of a debugging port.
- Your personal Chrome profile is never used. Certificate errors are never ignored.
- Cookies, authorization headers and bodies of recordings are not stored. The debug browser shows them for the open page,
  keeps them in memory only, and runs JavaScript in that page only when you enter it. Query parameters with sensitive names are redacted.
- Secrets for journeys stay in memory, and their values are masked in stored text. Password-like input is not captured.
- Imported archives are limited in size and entry count, accept known file names only, are checked by schema and
  checksum, and are added as new sessions. They are never unpacked to paths they name.
- Reports are self-contained, escape page content and contain no scripts from it.

**What to treat as sensitive:** the data folder. Raw traces, CPU profiles, heap snapshots, screenshots, source text and
Lighthouse reports can contain anything the page contained. The folder is not encrypted.

**Dependencies:** `pnpm audit --prod` reported no known vulnerabilities on 2026-12-28. This changes over time.

**Reporting:** open the **Security** tab of the repository on GitHub and choose **Report a vulnerability**. The report
is visible to the maintainers only. If that button is missing, open an issue that only asks for a private contact, without
any details. Only the newest release gets fixes.
