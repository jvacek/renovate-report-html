# AGENTS.md

Renovate `reportType=file` JSON in, one self-contained `index.html` out. Scripts are in `package.json`. How it fits together is in CONTRIBUTING.md.

## Rules

- **Report format is experimental upstream.** `src/report/schema.ts` lists only the fields we use, type-checks them strictly, and strips the rest. To use a new field, add it to the schema, then carry it through `data.ts`.
- **Logic goes in `src/report/`** as pure functions with Vitest tests. Components in `src/viewer/` only render. CLI behaviour (options, messages, exit codes) goes in `src/cli/run.ts`; `src/cli.ts` and `rust/` only supply file access through its `Host`.
- **Fixtures come from public repos only** (regenerate with `scripts/generate-report.sh`). Private reports go in the gitignored `fixtures/private/`. Fixtures are Renovate output as written by that script (it only swaps `$HOME` for `~`): never reformat them.
- **Template contract:** the CLI string-replaces `__RENOVATE_REPORT_DATA__` and `<title>` in the prebuilt `dist/viewer/index.html`, which both bundles import as text, so `vite build` runs before tsdown. Pass replacer functions to `.replace` so `$&` in report data stays literal. Biome skips `src/viewer/index.html` because it can't parse the placeholder.
- **Gate dev-only code on `__DEV_SERVER__`,** not `import.meta.env.DEV`. `DEV` follows `NODE_ENV`, so a build under Vitest would bundle the fixtures.
- **Datasources:** add the logo mapping in `src/viewer/datasource-icons.ts` (a Vite virtual module keeps only the path and colour). Registry links go in `src/report/registry.ts`.
- **Node:** the CLI supports every LTS line from 22 on, and CI runs tests on each. `@types/node` is pinned to the oldest one on purpose.
- **Pages:** the demo renders to `out/demo/`; `site/` is the root (the future project page).
- **Distribution:** npm `bin`, plus a standalone binary (`rust/`, QuickJS) for Linux x64/arm64 (musl) and macOS arm64, attached to each GitHub release. Code on the CLI path runs in both Node and QuickJS: no `node:` imports outside `src/cli.ts`, and no `Intl`, `Buffer` or other Node-only globals (`URL` is polyfilled in `src/binary.ts`). Keep runtime dependencies to zod. `scripts/check-binary.mjs` diffs the binary against the Node CLI; when you add an option or a message, add a case there.
- **CI:** pin actions to commit SHAs and give each job only the permissions it needs.
- **User-facing copy:** plain wording, no em-dashes.
- **Changelog:** a change people using the report would notice gets a line under `## Unreleased` in `CHANGELOG.md`, in the same commit. Keep it as short as possible: one line, a few words, saying what changed for them. No how, no why, no "so that". For example "Icons for buttons at the top of drill-down pages". Releases take their notes from it (RELEASING.md).
- **Toolbars:** build them with `Toolbar` and `useFilter` (`src/viewer/toolbar.tsx`). It lays out search box, match count, "Clear filters", then the filters and view controls you pass as children, and keeps the filter in the hash (add its params in `router.ts`). Placeholders start with "Filter". A filter with more than one value is a `FilterPicker` dropdown, not a row of chips, with options from `countValues`.

## Done means

`prek run --all-files`, `pnpm test` (the smoke test builds the page itself), `pnpm build && pnpm render:fixture`. If you touched the CLI path or `rust/` and have Rust, also `just check-binary`. prek only checks files git knows about, so new files need to be tracked first.
