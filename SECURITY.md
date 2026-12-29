# Security policy

Lagball opens web pages you choose and stores what it records on your computer. Test only sites you are authorized to
test.

## Supported versions

Only the newest [release](https://github.com/Sachingit01/Lagball/releases/latest) gets fixes.

## Reporting a vulnerability

Do **not** open a public issue, pull request or discussion.

1. Open <https://github.com/Sachingit01/Lagball/security/advisories/new> (the **Security** tab, then **Report a vulnerability**).
2. Say which version and operating system, the steps to reproduce, and what an attacker could do.
3. Use a test page. Do not include other people's data, or credentials.

The report is visible to the maintainers only. They confirm it, work on a fix, and agree with you on when to publish.
There is no promised response time and no paid bounty.

## Scope

| In scope | Out of scope |
| --- | --- |
| A visited page reaching your files or the app | Problems in Google Chrome itself: report those to Google |
| Secrets or recorded data leaving your computer | Recording a site you are not allowed to test |
| A crafted archive or config file that writes or runs something | Attacks that need control of your computer already |
| Script injection into the app window or a report | Missing code signing, which is known |

## Boundaries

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

## Treat as sensitive

Treat the data folder as sensitive. Raw traces, CPU profiles, heap snapshots, screenshots, source text and
Lighthouse reports can contain anything the page contained. The folder is not encrypted.

## Dependencies

`pnpm audit --prod` reported no known vulnerabilities on 2026-12-29. This changes over time.

## How the repository is protected

- Changes reach the release branches only through pull requests whose checks pass.
- CodeQL code scanning, secret scanning with push protection, and dependency alerts are on.
- Workflow actions are pinned to a commit, and pull requests get read access and no secrets.

## For users

- Download only from the [release page](https://github.com/Sachingit01/Lagball/releases), and compare the file with `SHA256SUMS`.
- The installers are not signed, so your system cannot verify the publisher.
