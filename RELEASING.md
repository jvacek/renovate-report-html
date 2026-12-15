# Releasing

Releases go to npm from GitHub Actions (`.github/workflows/release.yml`) when a version tag is pushed. Publishing uses npm trusted publishing, so there is no npm token anywhere, and npm attaches provenance automatically.

## Releasing a new version

From an up-to-date `main` with a clean working tree:

1. In [CHANGELOG.md](CHANGELOG.md), add a `## X.Y.Z - YYYY-MM-DD` heading under `## Unreleased`, so its lines move into the new version and `## Unreleased` stays, empty, for the next changes. Commit and push it.
2. Run `just release`. It checks that the working tree is clean, `main` matches `origin/main`, `## Unreleased` is empty, and every other `##` heading in the changelog is a version with a date. It prints the release notes for the newest version and asks you to confirm. Then it runs `npm version` with that version (which bumps `package.json`, commits and tags `vX.Y.Z`) and pushes the tag.

The workflow tests and packs the tagged commit, and builds the standalone binaries, each checked against the Node CLI (`.github/workflows/binary.yml`). It then waits for approval in the `npm` environment, publishes, and creates a GitHub release with that version's changelog section as its notes, and the package and the binaries attached. GitHub records a SHA-256 digest for each asset. The binaries get signed build provenance attestations. It stops before publishing if the changelog has no section for the version or a binary fails to build or match.

## Dry run

To check the release path without releasing, run the workflow by hand: `gh workflow run release.yml` (or Actions → Release → Run workflow). It runs everything except publishing: tests, the package, the binaries and their check against the Node CLI, and the release assets. Instead of creating a release it lists the assets and prints the Unreleased section of the changelog as the notes. It does record provenance attestations for the binaries it built, to test that step; they are accurate, since the workflow really built them from that branch.

## One-time setup

npm can only connect a workflow to a package that already exists, so the first version is published by hand.

1. **GitHub environment.** Settings → Environments → New environment `npm`. Add yourself as a required reviewer, and limit deployments to tags matching `v*`.
2. **First publish**, from a clean checkout of `main`:

   ```sh
   pnpm install --frozen-lockfile   # or: npx pnpm install --frozen-lockfile
   npm login
   npm version 0.1.0
   npm publish             # prepack builds dist/ first
   git push --follow-tags  # the workflow skips the publish (already on npm) and creates the GitHub release
   ```
3. **Trusted publisher**, within 2 days of the first publish or the setting expires: npmjs.com → renovate-report-html → Settings → Trusted publisher → GitHub Actions. Owner `jvacek`, repository `renovate-report-html`, workflow `release.yml`, environment `npm`.
4. **Lock it down.** Same page, Publishing access: "Require two-factor authentication and disallow tokens". From then on only the workflow can publish.
