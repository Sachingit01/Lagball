# Lagball agent notes

Master documents, which win over this file: `LAGBALL-AGENT-LOOP.md` and `LAGBALL-PHASE-PROMPTS.md`.
Verified status: `PROGRESS.md`. Decisions: `docs/adr/`. Commands: `README.md`.

- One phase at a time, and stop for the owner's approval unless the owner says otherwise.
- Never show invented measurements. Fixtures and stress data are labeled as such.
- Layers: renderer -> preload -> main -> engine (utility process) -> packages. The renderer has no Node access.
- New commands go in `packages/contracts/src/commands.ts`; both sides are validated from there.
- Migrations in `packages/storage/src/migrations.ts` are append-only.
- The command line tool (`apps/cli`) uses the engine directly. Do not add logic there that the app also needs.
- `docs/limitations.md` lists what is untested or missing. Keep it true.

## Website

`website/` has to match the app. A change to the app is not finished until:

- its documentation (`website/src/content/docs`), features, questions and screenshots (`website/src/shots`) are true again;
- the roadmap no longer lists what is now done.

With a release: remove the remarks "the release after <old version>" (search `website/src` and `README.md`).
After publishing a release: run `pnpm snapshot` in `website/`, commit `releases.json`, merge, and check the live
downloads and changelog pages. While the repository is private, the site shows only what is in that file.
