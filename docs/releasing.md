# Releasing

For maintainers. Changes move by pull request from a branch to `development`, then `staging`, then `main`.

1. Set the version in `apps/desktop/package.json` and `apps/cli/package.json`, and write the `CHANGELOG.md` section.
2. Merge to `main`.
3. Run the **Installers** workflow on `main`. All three jobs must pass.
4. Run **Release draft** with the number of that run. It builds and tests the Debian package and creates a draft with all
   installers and `SHA256SUMS`.
5. Write the release notes (install steps, changes, known limits), then publish the draft.
6. In `website/`, run `pnpm snapshot` and commit `src/content/releases.json`. Update the test table in the README.
7. Check the downloads and changelog pages of the website.
