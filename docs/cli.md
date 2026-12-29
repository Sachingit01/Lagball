# Command line

The command line tool uses the same engine as the app, without Electron or a display. It needs Node 24 and Google Chrome.

```sh
pnpm install && pnpm build:cli
node apps/cli/dist/lagball.mjs init --url https://example.com/
node apps/cli/dist/lagball.mjs run --release "$(git rev-parse --short HEAD)" --json > result.json
```

The built file loads Playwright, Lighthouse and SQLite from this repository's `node_modules`, so run it from here.
It is not published as a package. `--help` lists all commands and options.

## Config

`lagball.config.json` is versioned (`"version": 1`) and validated; unknown keys are errors.

| Key | Meaning | Default |
| --- | --- | --- |
| `project`, `baseUrl` | Name, and the site to measure | required |
| `path` | Page to record when there is no scenario | `/` |
| `capture` | Any recording setting of the app, such as `device`, `network`, `cpuSlowdown`, `mode` | desktop, unthrottled, headless, 15 s |
| `runs` | Recordings per scenario | 3 |
| `scenarios` | Journeys: `formatVersion`, `name`, `iterations`, `steps` | none |
| `budgets` | `name`, `metric`, `kind`, `warn`, `fail`, `missing`, `resourceType`, `urlContains` | none |
| `dataDir`, `output` | Folders relative to the config, and report formats | `.lagball`, `lagball-reports` with html and json |
| `retentionDays` | Deletes older unpinned sessions after a run | keep all |

Flags win over the config. Secrets are never in the config: a step names one, and its value comes from
`LAGBALL_SECRET_<NAME>`.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success, all budgets passed (warnings included) |
| 1 | Could not run: configuration, browser, unreachable page, interruption |
| 2 | A budget failed |
| 3 | A measurement is incomplete, so the result is not a pass |

If several apply, 1 wins over 2, and 2 wins over 3. Results go to stdout, progress and errors to stderr.

## CI example

This is documentation only. No workflow is set up in this repository.

```yaml
- run: pnpm install --frozen-lockfile && pnpm build:cli
- run: node apps/cli/dist/lagball.mjs run --release "$GITHUB_SHA" --json > result.json
  env:
    LAGBALL_SECRET_LOGIN: ${{ secrets.TEST_LOGIN }}
```

Shared runners vary in speed. Compare runs from the same kind of machine only: Lagball refuses a verdict when the
recorded hardware differs.
