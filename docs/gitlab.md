# GitLab

A scheduled pipeline that runs Renovate in dry-run mode over your projects, renders the report, and publishes it on GitLab Pages.

## Tokens

Add these as masked CI/CD variables:

- `RENOVATE_TOKEN`: a group or project access token with the **Reporter** role and the `read_api` and `read_repository` scopes, covering the projects you want in the report.
- `GITHUB_COM_TOKEN`: any GitHub token (no scopes needed). Renovate uses it for lookups on github.com, such as GitHub Actions tags, and hits rate limits without it.

## Pipeline

`.gitlab-ci.yml`:

```yaml
renovate:
  image: ghcr.io/renovatebot/renovate:44
  rules:
    - if: $CI_PIPELINE_SOURCE == "schedule"
  script:
    # [...] add your other settings: --platform, --endpoint, --dry-run, projects
    - >
      renovate
      --report-type=file
      --report-path=renovate-report.json
  artifacts:
    paths: [renovate-report.json] # the pages job reads the report from here

pages:
  image: node:24-alpine
  needs: [renovate]
  rules:
    - if: $CI_PIPELINE_SOURCE == "schedule"
  script:
    - npx --yes renovate-report-html renovate-report.json -o public/ --title "Renovate report" --endpoint="$CI_SERVER_URL"
  pages: true
```

The Renovate image has Node but not `npx`, so a second job on a Node image renders the page.

`--endpoint` points the repository and merge request links at your GitLab instance. Without it they go to gitlab.com.

`pages: true` needs GitLab 17.10 or later. On older versions, keep the job name `pages` and add `artifacts: { paths: [public/] }`.

Then create a schedule under **Build → Pipeline schedules**. To keep the report private, drop `pages: true` and add `artifacts: { paths: [public/] }` instead, or restrict Pages access in the project settings.

## Project icons

By default the page loads project and group icons straight from GitLab. Group icons show in the **Folders** view of the repository list. Loading them from GitLab only works for public projects and groups: browsers don't send your GitLab login along with images on another site, and GitLab Pages counts as another site.

For private projects, download the icons in the pipeline and pass the folder with `--icons`. The page then carries them itself. Replace the `pages` job with one that fetches the icons, shrinks them to 64 px, and renders the page:

```yaml
pages:
  image: node:24-alpine
  needs: [renovate]
  rules:
    - if: $CI_PIPELINE_SOURCE == "schedule"
  script:
    - apk add --no-cache curl imagemagick imagemagick-jpeg imagemagick-webp
    - |
      node -e '
        const repos = Object.keys(require("./renovate-report.json").repositories);
        const groups = new Set(repos.flatMap((r) => r.split("/").slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join("/"))));
        for (const r of repos) console.log("projects", r, encodeURIComponent(r));
        for (const g of groups) console.log("groups", g, encodeURIComponent(g));
      ' |
      while read -r kind name id; do
        curl -sfL -H "PRIVATE-TOKEN: $RENOVATE_TOKEN" -o icon "$CI_API_V4_URL/$kind/$id/avatar" || continue
        mkdir -p "icons/$(dirname "$name")"
        magick "icon[0]" -resize "64x64>" "icons/$name.webp" || echo "Could not convert the icon of $name"
      done
    - npx --yes renovate-report-html renovate-report.json -o public/ --title "Renovate report" --endpoint="$CI_SERVER_URL" --icons icons/
  pages: true
```

Alpine's `imagemagick` package reads PNG, GIF, BMP and ICO; `imagemagick-jpeg` and `imagemagick-webp` add the other formats GitLab accepts for icons. `-L` follows the redirect GitLab sends for moved or renamed projects. Projects and groups without an icon get a letter tile. `--icons` takes any folder laid out as `<project or group path>.<ext>`, such as `icons/my-group/subgroup/project-b.png` or `icons/my-group.png`, so you can also supply your own images.

## Badges

Add `--badges` to the `npx renovate-report-html` line and the page comes with status badges:

- `badges/<project path>/updates.svg`: pending updates, red when one is a major, yellow for minor, blue for the rest, green when up to date.
- `badges/<project path>/problems.svg`: problems Renovate logged, red for errors, orange for warnings only, green for none.
- `badges/problems.svg`: the same for the whole run, every repository's problems and the run's own. Handy on the repository that runs Renovate.

To show them on every project in a group, add a badge under the group's **Settings → General → Badges**. GitLab fills in `%{project_path}` for each project. Load the image from the job's artifacts on GitLab itself, not from Pages:

- Link: `https://<your pages site>/#/repo/%{project_path}`
- Badge image URL: `https://<gitlab host>/<report project>/-/jobs/artifacts/main/raw/public/badges/%{project_path}/updates.svg?job=pages`

Add a second one with `problems.svg` if you want both. Set `job=` to the name of the job that renders the page, as is, such as `job=renovate:report`. Don't URL-encode it: GitLab encodes a `%` in a badge URL again when it shows the badge, so `renovate%3Areport` would ask for a job that doesn't exist.

On GitLab, the image loads with your GitLab login, so it works for private report projects: anyone who can download the report project's artifacts sees the badges. A Pages URL only works when Pages has no access control, because the browser doesn't send your Pages login with images on GitLab pages. A project Renovate doesn't cover shows a broken image, so set the badge on groups Renovate covers in full.

## Options

- `--dry-run=full` also lists the branches Renovate would create. Nothing is pushed either way.
- `--autodiscover` instead of a project list scans everything the token can see.
- Already running [renovate-runner](https://gitlab.com/renovate-bot/renovate-runner)? Set `RENOVATE_REPORT_TYPE: file` and `RENOVATE_REPORT_PATH: renovate-report.json` on that job, keep the file as an artifact, and render it in a later job.
