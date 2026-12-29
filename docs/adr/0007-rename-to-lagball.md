# ADR 0007: PULSE is renamed to Lagball

Status: accepted. Date: 2026-12-29.

The owner chose the name Lagball and supplied the logo (`brand/`).

| Topic | Decision | Reason |
| --- | --- | --- |
| Product, packages, installers, program file, command line | All named `lagball` | One name everywhere. The repository was private, so no outside script depended on the old names |
| Data folder | An existing `PULSE` folder stays in use | Nobody may lose recordings, and moving a folder can fail halfway |
| Database `pulse.sqlite`, archive and report format ids | Unchanged | They are inside stored data. Renaming them would need a migration for no visible gain |
| Old `.pulse` archives | Still open | Files that people already have |
| Master documents `PULSE-*.md`, past changelog and progress entries | Unchanged | History, and the owner's own files |
