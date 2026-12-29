# Contributing

Lagball is licensed under [Apache-2.0](LICENSE). Contributions are accepted under the same license (its section 5).

1. Read `AGENTS.md` and `docs/architecture.md`.
2. `pnpm install`, then make the smallest change that solves the problem.
3. Add or update a test for each behavior change. Use `fixtures/` for pages with known defects, never a real site.
4. Run `pnpm typecheck`, `node_modules/.bin/tsc -p tests`, `pnpm lint` and `pnpm test`. For the interface also
   `pnpm package && pnpm deb && pnpm e2e`.

5. Open a pull request against the `development` branch, not `main`. Its tests run automatically. A maintainer reviews
   and merges it.

- Migrations are append-only. Change an exported or stored format only with a new version number.
- A new dependency needs a reason, an exact version and a fresh `pnpm notices`.
- Never show a number that was not measured. Label estimates and test data.
- No credentials, customer data or recordings of real sites in the repository.
