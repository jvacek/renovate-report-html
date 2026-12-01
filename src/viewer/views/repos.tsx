import { useMemo } from "preact/hooks";
import { hasOpenChanges, openChanges } from "../../report/changes.ts";
import type { ReportData, Repository } from "../../report/data.ts";
import { hasGroups, type TreeRow, treeChildren, treeRowKey, treeRows } from "../../report/groups.ts";
import { changeTerms } from "../../report/platform.ts";
import { type DepStats, depStats } from "../../report/stats.ts";
import {
  Age,
  ageInfo,
  type Column,
  ColumnPicker,
  Count,
  libYearsInfo,
  orderUpdateTypes,
  ProblemCount,
  SortableTable,
  UpdateCounts,
  updateTypesInfo,
  useHiddenColumns,
} from "../components.tsx";
import { RepoTreeCell, type RepoView, RepoViewToggle, useRepoView } from "../repo-view.tsx";
import { href, NO_SEARCH_FILTER, type SearchFilter } from "../router.ts";
import { Toolbar, useFilter } from "../toolbar.tsx";

interface Stats extends DepStats {
  problems: number;
  openChanges: number;
  libYears?: number;
}

/** One repository, or a group folder with the totals of every repository below it. */
type RepoRow = TreeRow<Repository, Stats>;

function statsOf(repos: Repository[]): Stats {
  const libYears = repos.flatMap((repo) => (repo.libYears === undefined ? [] : [repo.libYears]));
  return {
    ...depStats(repos),
    problems: repos.reduce((sum, repo) => sum + repo.problems.length, 0),
    openChanges: repos.reduce((sum, repo) => sum + openChanges(repo).length, 0),
    libYears: libYears.length ? libYears.reduce((a, b) => a + b, 0) : undefined,
  };
}

const repoName = (repo: Repository) => repo.name;
const repoOf = (repo: Repository) => repo;

function RepoCell({ row, data, view }: { row: RepoRow; data: ReportData; view: RepoView }) {
  return (
    <span class="with-problems">
      <RepoTreeCell row={row} repoOf={repoOf} view={view} data={data} />
      <ProblemCount count={row.problems} after />
    </span>
  );
}

/** `changesLabel` is unset when no repository has an open change, which hides the column. */
function columnsFor(updateTypes: string[], data: ReportData, view: RepoView, changesLabel?: string): Column<RepoRow>[] {
  const changes: Column<RepoRow>[] = changesLabel
    ? [
        {
          label: changesLabel,
          class: "num",
          descFirst: true,
          sort: (r) => r.openChanges,
          render: (r) => <Count value={r.openChanges} />,
        },
      ]
    : [];
  return [
    {
      label: "Repository",
      sort: (r) => r.label,
      render: (r) => <RepoCell row={r} data={data} view={view} />,
    },
    { label: "Deps", class: "num", descFirst: true, sort: (r) => r.deps, render: (r) => <Count value={r.deps} /> },
    {
      label: "Outdated",
      class: "num",
      descFirst: true,
      sort: (r) => r.depsWithUpdates,
      render: (r) => <Count value={r.depsWithUpdates} />,
    },
    {
      label: "Skipped",
      class: "num",
      descFirst: true,
      sort: (r) => r.skipped,
      render: (r) => (
        <span
          title={Object.entries(r.skippedByReason)
            .sort((a, b) => b[1] - a[1])
            .map(([reason, n]) => `${reason}: ${n}`)
            .join("\n")}
        >
          {r.item && r.skipped ? (
            <a href={href.skipped({ repos: [r.item.name], includeConfigured: true })}>{r.skipped}</a>
          ) : (
            <Count value={r.skipped} />
          )}
        </span>
      ),
    },
    {
      label: "Updates",
      info: updateTypesInfo("Available updates"),
      descFirst: true,
      sort: (r) => r.updates,
      render: (r) => <UpdateCounts counts={r.updatesByType} types={updateTypes} />,
    },
    ...changes,
    {
      label: "Oldest",
      info: ageInfo,
      class: "num",
      descFirst: true,
      sort: (r) => r.oldestAgeInDays,
      render: (r) => <Age days={r.oldestAgeInDays} />,
    },
    {
      label: "Libyears",
      info: libYearsInfo,
      class: "num",
      descFirst: true,
      sort: (r) => r.libYears,
      render: (r) => <Count value={r.libYears} format={(years) => years.toFixed(1)} />,
    },
  ];
}

export function ReposView({ data, filter }: { data: ReportData; filter: SearchFilter }) {
  const { repositories } = data;
  const f = useFilter(filter, href.repos, NO_SEARCH_FILTER);
  // Only offer other views when names have a path to hide or nest.
  const nested = hasGroups(repositories.map(repoName));
  const [activeView, setView] = useRepoView(nested);
  // One slot per update type that occurs anywhere, so counts line up across rows.
  const updateTypes = useMemo(
    () => orderUpdateTypes(Object.keys(depStats(repositories).updatesByType)),
    [repositories],
  );
  const columns = useMemo(
    () =>
      columnsFor(
        updateTypes,
        data,
        activeView,
        // A column of zeros says nothing, so it only shows when some repository has an open change.
        hasOpenChanges(repositories) ? `Open ${changeTerms(repositories[0]?.platform).short}s` : undefined,
      ),
    [updateTypes, repositories, data, activeView],
  );
  const [hidden, setHidden] = useHiddenColumns("repos");
  const shownColumns = useMemo(() => columns.filter((c) => !hidden.includes(c.label)), [columns, hidden]);
  const needle = f.current.query.trim().toLowerCase();
  const matching = useMemo(
    () => (needle ? repositories.filter((repo) => repo.name.toLowerCase().includes(needle)) : repositories),
    [repositories, needle],
  );
  const rows = useMemo(
    () => treeRows(matching, activeView, { nameOf: repoName, keyOf: repoName, totalsOf: statsOf }),
    [matching, activeView],
  );

  return (
    <>
      <h1>Repositories</h1>
      <Toolbar filter={f} placeholder="Filter repositories" shown={matching.length} total={repositories.length}>
        {nested && <RepoViewToggle view={activeView} onChange={setView} />}
        <ColumnPicker columns={columns.slice(1)} hidden={hidden} onChange={setHidden} />
      </Toolbar>
      <SortableTable
        columns={shownColumns}
        rows={rows}
        rowKey={treeRowKey}
        childrenOf={activeView === "folders" ? treeChildren : undefined}
        initialSort={{ column: 0, desc: false }}
        empty={repositories.length ? "No repositories match this filter." : "The report has no repositories."}
      />
    </>
  );
}
