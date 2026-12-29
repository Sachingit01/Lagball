# Contributing to Lagball

Thank you for helping. Lagball is licensed under [Apache-2.0](LICENSE), and contributions are accepted under the same
license (its section 5). Everyone follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Where does my contribution go?

| You have | Do this |
| --- | --- |
| A small fix or a documentation correction | Open a pull request |
| A bug you cannot fix | Open a [bug report](https://github.com/Sachingit01/Lagball/issues/new?template=bug_report.yml) |
| A new feature or a large change | Open a [feature request](https://github.com/Sachingit01/Lagball/issues/new?template=feature_request.yml) first, and wait for agreement |
| A security problem | Follow [SECURITY.md](SECURITY.md), never a public issue |

## Principles

- **Never show a number that was not measured.** Label estimates and test data.
- **Make the smallest change that solves the problem.** No unrelated reformatting or renaming.
- **Keep data on the user's computer.** Nothing is uploaded.
- **Keep the boundaries.** The window has no Node access, and Chrome's sandbox and certificate checks stay on.

## Set up

You need Node 24, pnpm 11.9 and Google Chrome.

```sh
git clone https://github.com/<your-account>/Lagball.git
cd Lagball
git switch development
pnpm install
pnpm dev
```

The layout, the commands and common changes are described in [docs/development.md](docs/development.md).

## Make a change

1. Fork the repository and create a branch from `development`, such as `fix/short-name` or `feat/short-name`.
2. For a bug, first write a test that fails.
3. Make the change. Add or update a test for each change of behavior. Use `fixtures/` for pages with known defects,
   never a real site.
4. **Run the checks before you open the pull request.** All of them must pass on your computer:

   ```sh
   pnpm lint
   pnpm knip        # unused files, exports and dependencies
   pnpm typecheck
   node_modules/.bin/tsc -p tests
   pnpm test
   ```

   If you changed the interface, also run the app tests (on Ubuntu): `pnpm package && pnpm deb && pnpm e2e`.
   If you changed `website/`, run these in that folder. `pnpm e2e` builds the site and opens the home page in Chromium.

   ```sh
   pnpm exec playwright install chromium   # once
   pnpm typecheck
   pnpm knip
   pnpm test
   pnpm e2e
   pnpm test:site   # uses the site that e2e built
   ```

5. Keep documentation true: `docs/`, `docs/limitations.md` and `website/`.

## Pull requests

- Target `development`, not `main`.
- Open it only after the checks above pass, and list the ones you ran. If one fails for a reason outside your change, say so.
- Say what changes, why, and **how you checked it**. For anything visible, add a screenshot or a short recording made
  with a test page.
- Commit messages start with a type: `fix:`, `feat:`, `docs:`, `test:`, `chore:`.
- The `app` and `website` checks must pass and review comments must be resolved. A maintainer reviews and merges.
- Checks on a first pull request from outside start after a maintainer approves them.

## Coding rules

- TypeScript, formatted and linted by Biome. No `any`, and no comment that silences a check without a reason.
- Comments say why, not what.
- Validate input where it enters, and fail with a clear message. Do not swallow errors.
- Migrations are append only. A stored or exported format changes only with a new version number.
- A new dependency needs a reason, an exact version and a fresh `pnpm notices`. Prefer the standard library.
- Interface changes work with the keyboard, have labels, and follow [ui-guidelines](docs/ui-guidelines.md).
- No credentials, customer data or recordings of real sites in the repository.

## Releases

Maintainers only: [docs/releasing.md](docs/releasing.md).
