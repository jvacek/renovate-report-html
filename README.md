# renovate-report-html

[![npm](https://img.shields.io/npm/v/renovate-report-html)](https://www.npmjs.com/package/renovate-report-html)
[![License: MIT](https://img.shields.io/npm/l/renovate-report-html)](LICENSE)

Turn a [Renovate](https://docs.renovatebot.com/) JSON report into one interactive HTML page. Think coverage report, but for dependency updates across all your repositories.

See which dependencies are outdated, which repositories have drifted to different versions of the same package, and which Renovate pull requests are still open, for a whole GitHub organisation or GitLab group in one place. It runs in any CI pipeline and needs no server.

**[See the demo](https://jvacek.github.io/renovate-report-html/demo/)**

- Pending updates by type, skipped dependencies and Renovate's problems, at a glance
- Every repository, down to each package file and dependency
- Every package across repositories: who is on which version, with outliers marked
- Navigate to Renovate's open pull or merge requests per repository, and see which ones update each package
- Colour-coded dependency age, sortable tables, search, and a link for every view
- One self-contained file: open it locally, attach it to a CI job, or publish it on Pages

## Install

There are two builds. Both take the same options and write the same page.

### npm

Needs Node 22.12 or later:

```sh
npx renovate-report-html --help
```

### Standalone binary

A single file of under 2 MB with nothing else to install, for Linux (x64 and arm64, static, so Alpine works too) and macOS (Apple silicon). Download the one for your platform from the [releases](https://github.com/jvacek/renovate-report-html/releases):

```sh
curl -fsSL -o renovate-report-html \
  https://github.com/jvacek/renovate-report-html/releases/latest/download/renovate-report-html-linux-x64
chmod +x renovate-report-html
./renovate-report-html --help
```

The binary is slower than Node on very large reports (a few seconds for 30 MB), which rarely matters in CI.

## Usage

```sh
# Genereate a report if you don't have one yet
npx renovate --platform=github --dry-run=lookup  --report-type=file --report-path=renovate-report.json  my-org/repo-a my-org/repo-b

# Turn it into a page
renovate-report-html renovate-report.json
# or...
npx renovate-report-html renovate-report.json

```

| Option                  | Default                      | Description                                                                                                                                                                   |
| ----------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-o`, `--output <dir>`  | current directory            | Directory to write `index.html` into. Created if missing.                                                                                                                     |
| `-t`, `--title <title>` | `Renovate report`            | Page title.                                                                                                                                                                   |
| `--endpoint <url>`      | `github.com` or `gitlab.com` | Your self-hosted GitHub or GitLab, either the value you give Renovate's `--endpoint` or the web URL. Repository and pull request links point there.                           |
| `--icons <dir>`         | none                         | Where to embed repository and group icons from. See [project icons](docs/gitlab.md#project-icons).                                                                            |
| `--badges`              | off                          | Also write SVG status badges per repository to `badges/<repository>/updates.svg` and `problems.svg`, plus `badges/problems.svg` for the whole run. Setup: [GitHub](docs/github.md#badges), [GitLab](docs/gitlab.md#badges). |
| `-h`, `--help`          |                              | Show the help.                                                                                                                                                                |

Exit codes:

| Code | Meaning                                                                 |
| ---- | ----------------------------------------------------------------------- |
| `0`  | Page written.                                                           |
| `1`  | The report couldn't be read or parsed, or the page couldn't be written. |
| `2`  | Wrong command line, such as an unknown option or a missing report path. |

## Guides

Setup guides with ready-to-use CI pipelines:

- [GitHub](docs/github.md): scheduled workflow, published on GitHub Pages
- [GitLab](docs/gitlab.md): scheduled pipeline, published on GitLab Pages, with icons for private projects
- [Local](docs/local.md): one checkout on your machine, no token needed

GitHub, GitLab and local reports are tested, including a weekly check against the latest Renovate release. Reports from other Renovate platforms may work but aren't tested.

> [!WARNING]
> Renovate's report format is experimental and can change between minor releases. If a Renovate version breaks the page, the CLI names the field that changed; please [open an issue](https://github.com/jvacek/renovate-report-html/issues) with that output.

## Changelog

What changed in each version is in [CHANGELOG.md](CHANGELOG.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Datasource logos are from [Simple Icons](https://simpleicons.org) (CC0).
