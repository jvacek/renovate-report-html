import type { ChangesByUse } from "../../report/changes.ts";
import type { ReportData } from "../../report/data.ts";
import { changeTerms } from "../../report/platform.ts";
import { registryLink } from "../../report/registry.ts";
import {
  type DepRef,
  isBehind,
  newestInUse,
  type PackageUsage,
  type VersionCount,
  versionCounts,
} from "../../report/stats.ts";
import {
  Age,
  ageInfo,
  type Column,
  Count,
  CurrentVersion,
  changesColumn,
  DepName,
  ExternalButton,
  Occurrences,
  RepoLink,
  RepoList,
  SortableTable,
  Stat,
  Updates,
} from "../components.tsx";
import { DatasourceIcon } from "../datasource-icon.tsx";
import { href } from "../router.ts";

function baseColumns(newest: string | undefined, report: ReportData): Column<DepRef>[] {
  return [
    {
      label: "Repository",
      sort: (r) => r.repo,
      render: (r) => <RepoLink name={r.repo} report={report} />,
    },
    {
      label: "File",
      sort: (r) => r.packageFile,
      // Manager and type go under the path, so the table stays narrow enough to fit.
      render: (r) => (
        <>
          <code>{r.packageFile}</code> <Occurrences dep={r.dep} />
          <div class="file-meta">{[r.manager, r.dep.depType].filter(Boolean).join(" · ")}</div>
        </>
      ),
    },
    {
      label: "Current",
      sort: (r) => r.dep.currentVersion ?? r.dep.currentValue,
      render: (r) =>
        isBehind(r.dep, newest) ? (
          <span class="behind" title={`Behind ${newest}, the newest version in use`}>
            <CurrentVersion dep={r.dep} />
          </span>
        ) : (
          <CurrentVersion dep={r.dep} />
        ),
    },
    {
      label: "Age",
      info: ageInfo,
      class: "num",
      descFirst: true,
      sort: (r) => r.dep.currentVersionAgeInDays,
      render: (r) => <Age days={r.dep.currentVersionAgeInDays} timestamp={r.dep.currentVersionTimestamp} />,
    },
    {
      // A skipped use gets no updates, so its skip reason fills the cell instead.
      label: "Updates",
      descFirst: true,
      sort: (r) => r.dep.updates.length,
      render: (r) => (
        <>
          <Updates updates={r.dep.updates} />
          {r.dep.skipReason && <span class="badge skipped">skipped: {r.dep.skipReason}</span>}
        </>
      ),
    },
  ];
}

const versionColumns = (report: ReportData): Column<VersionCount>[] => [
  {
    label: "Version",
    sort: (v) => v.version,
    render: (v) => (
      <span class="version">
        {v.version}
        {v.outlier && <span class="badge outlier-badge">outlier</span>}
      </span>
    ),
  },
  { label: "Uses", class: "num", descFirst: true, sort: (v) => v.uses, render: (v) => <Count value={v.uses} /> },
  {
    label: "Age",
    info: ageInfo,
    class: "num",
    descFirst: true,
    sort: (v) => v.ageInDays,
    render: (v) => <Age days={v.ageInDays} />,
  },
  {
    label: "Repositories",
    descFirst: true,
    sort: (v) => v.repos.length,
    render: (v) => <RepoList repos={v.repos} report={report} />,
  },
];

export function PackageView({
  usage,
  changesFor,
  report,
}: {
  usage: PackageUsage;
  changesFor: ChangesByUse;
  report: ReportData;
}) {
  const changes = usage.usages.flatMap(changesFor.open);
  const changeCount = new Set(changes.map((c) => `${c.repo.name}#${c.branch.prNo}`)).size;
  const heldBack = usage.usages.some((ref) => changesFor.heldBack(ref).length > 0);
  const terms = changeTerms(report.repositories[0]?.platform);
  const base = baseColumns(newestInUse(usage), report);
  const changesCol = changesColumn(`Open ${terms.short}`, {
    ...changesFor,
    term: terms.short,
    platformUrl: report.platformUrl,
  });
  const columns = changeCount || heldBack ? [...base, changesCol] : base;
  const first = usage.usages[0]?.dep;
  const links = usage.usages.find(({ dep }) => dep.sourceUrl || dep.homepage || dep.changelogUrl)?.dep;
  const registry = first && registryLink(first);
  const names = [...new Set(usage.usages.map(({ dep }) => dep.name))].filter((name) => name !== usage.name);
  const versions = versionCounts(usage);

  return (
    <>
      <p class="crumbs">
        <a href={href.packages()}>Packages</a> /
      </p>
      <h1 class="with-icon">
        <DatasourceIcon datasource={usage.datasource} />
        {first?.unnamed ? <DepName dep={first} /> : usage.name}
      </h1>
      <p class="muted">
        {usage.datasource && <>Datasource {usage.datasource}. </>}
        {names.length > 0 && <>Also named {names.join(", ")}.</>}
      </p>
      <p class="actions">
        {registry && (
          <ExternalButton href={registry.url} icon="package" primary>
            View on {registry.label}
          </ExternalButton>
        )}
        {links?.sourceUrl && links.sourceUrl !== registry?.url && (
          <ExternalButton href={links.sourceUrl} icon="source">
            Source
          </ExternalButton>
        )}
        {links?.homepage && (
          <ExternalButton href={links.homepage} icon="homepage">
            Homepage
          </ExternalButton>
        )}
        {links?.changelogUrl && (
          <ExternalButton href={links.changelogUrl} icon="changelog">
            Changelog
          </ExternalButton>
        )}
      </p>
      <div class="stats">
        <Stat label="Repositories" value={usage.repos.length} />
        <Stat label="Uses" value={usage.usages.length} />
        <Stat label="Versions in use" value={versions.length} tone={versions.length > 1 ? "warn" : undefined} />
        {usage.latest && <Stat label="Newest available" value={usage.latest} />}
        {changeCount > 0 && <Stat label={`Open Renovate ${terms.short}s`} value={changeCount} />}
      </div>
      <section>
        <h2>Versions in use</h2>
        <SortableTable
          columns={versionColumns(report)}
          rows={versions}
          rowKey={(v) => v.version}
          initialSort={{ column: 1, desc: true }}
        />
      </section>
      <section>
        <h2>All uses</h2>
        <SortableTable
          columns={columns}
          rows={usage.usages}
          rowKey={(r) => `${r.repo}:${r.packageFile}:${r.dep.depType}`}
          initialSort={{ column: 3, desc: true }}
        />
      </section>
    </>
  );
}
