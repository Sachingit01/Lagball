# ADR 0006: Debug browser

Status: proposed, waiting for the owner to try it. Date: 2026-12-29.

The owner asked for the essential abilities of Chrome DevTools and Lighthouse. Audits, vitals, traces, CPU profiles, heap
snapshots, coverage, rendering and comparison existed and were kept. Missing were the tools for a page that is open now.

| Topic | Built | Reason | Cost to change |
| --- | --- | --- | --- |
| Embedding Chrome DevTools | No, own views over the protocol | Its frontend needs a debugging port or a private build, and would duplicate the existing views | High |
| One browser, five views | One session per app, shared by Elements, Console, Sources, Application and Network | One place to open, steer and close | Medium |
| Separate from recording | Recordings, audits and the debug browser exclude each other | Breakpoints and enabled domains slow a page down, so no number may come from there | Low |
| Storage | Nothing is stored | It shows cookies, headers and bodies, which recordings leave out | Low |
| Source maps | Loaded through the page's network by Chrome | Works with logins and local files of the site. Sectioned maps are not read | Medium |
| Script editing, reformatting | Not built | Live edits fail on many changes, and reformatting needs a parser as a dependency | Medium |
| Suspected leaks | Constructors that grow between all of at least three snapshots | One step of growth is usual. A simple rule can be explained and checked | Low |
