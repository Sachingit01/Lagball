# Lagball website

The official website and documentation of Lagball. A separate Next.js application: it shares no code or dependencies with the desktop application, and can be deployed alone.

## Commands

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm typecheck
pnpm test         # logic: releases, search, navigation, page load
pnpm build && pnpm test:site   # the built site in Chrome: accessibility, keyboard, links, layout
pnpm knip         # unused files, exports and dependencies
pnpm e2e          # builds, then a smoke test in Chromium (once: pnpm exec playwright install chromium)
pnpm snapshot     # saves the published releases to src/content/releases.json, needs the gh command
```

Format and lint from the root of the repository with `pnpm lint`.

## Where things are

| What                                                | Where                     |
| --------------------------------------------------- | ------------------------- |
| Product name, links, navigation                     | `src/config/site.ts`      |
| Order, titles and descriptions of the documentation | `src/config/docs.ts`      |
| Documentation pages                                 | `src/content/docs/*.mdx`  |
| Roadmap and privacy policy                          | `src/content/pages/*.mdx` |
| Features, questions, tool comparison                | `src/content/*.ts`        |
| Measured values in the demonstrations               | `src/content/fixture.ts`  |
| Screenshots                                         | `src/shots`               |

Add a documentation page: add it to `src/config/docs.ts` and create the file with the same name.

## Releases

Pages read the releases from GitHub once an hour, without a token. A new release appears by itself. If GitHub does not answer, `src/content/releases.json` is used.

Run `pnpm snapshot` after each release, so that the saved copy stays current.

## Deploy to Vercel

1. Import the repository and set **Root Directory** to `website`. Vercel detects Next.js and pnpm.
2. For a custom domain, set `NEXT_PUBLIC_SITE_URL`, for example `https://lagball.example`. Without it, the production domain that Vercel provides is used in canonical addresses and the sitemap.

No other variables, no database and no secrets are needed.
