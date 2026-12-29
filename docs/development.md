# Development

Needs Node 24, pnpm 11.9 and Google Chrome. Commands are listed under "Build from source" in the
[README](../README.md).

## Layout

| Folder | Content |
| --- | --- |
| `apps/desktop` | Electron app: main process, preload and the React window |
| `apps/cli` | Command line tool |
| `packages` | The engine and its parts, see [architecture](architecture.md) |
| `tests` | Tests across packages and tests of the packaged app (`*.e2e.ts`) |
| `fixtures` | Test pages with known defects |
| `website` | Website and user documentation, a separate Next.js project |
| `scripts` | Installers and third-party notices |

## Common changes

**A new command from the window to the engine**

1. Define its input and output in `packages/contracts/src/commands.ts`. Both sides are validated from there.
2. Add its handler in `packages/engine/src/engine.ts`. The type check fails while one is missing.
3. Add a test.

**A database change:** add a new entry at the end of `packages/storage/src/migrations.ts`. Never edit an old one.

**Something both the app and the command line tool need:** put it in a package, not in `apps/`.

## Tests

| Command | Covers |
| --- | --- |
| `pnpm test` | Unit, engine and command line tests. Starts real Chrome |
| `pnpm e2e` | The packaged app. Needs `pnpm package` and, on Ubuntu, `pnpm deb` |
| `pnpm bench` | Measurements on generated data |
| `pnpm knip`, also in `website/` | Unused files, exports and dependencies |
| `pnpm e2e` in `website/` | Builds the site and opens the home page in Chromium, without access to other hosts. Needs `pnpm exec playwright install chromium` once |
| `pnpm test` in `website/` | Website logic; `pnpm test:site` checks the built site |

Every pull request runs lint, type checks, `pnpm test` and the website checks on Ubuntu. Windows and macOS installers
are built and tested by the "Installers" workflow, which a maintainer starts.
