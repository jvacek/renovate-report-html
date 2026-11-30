import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ReportData } from "../../report/data.ts";
import { platformLinks } from "../../report/platform.ts";
import {
  CONFIGURED_SKIP_REASONS,
  managerDatasources,
  matchesSkipped,
  NO_SKIPPED_FILTER,
  type SkippedDep,
  type SkippedFilter,
  skipMatrix,
  skippedDeps,
} from "../../report/skipped.ts";
import { packageId } from "../../report/stats.ts";
import {
  ClearFilters,
  type Column,
  Count,
  CurrentVersion,
  DepName,
  EmptyState,
  FileLink,
  FilterPicker,
  Occurrences,
  RepoLink,
  SkipBadge,
  SortableTable,
  skipReasonsInfo,
} from "../components.tsx";
import { DatasourceIcon } from "../datasource-icon.tsx";
import { href, replaceHash } from "../router.ts";

const SEARCH_DELAY_MS = 300;

function columns(
  report: ReportData,
  fileUrl: (ref: SkippedDep) => string | undefined,
  reasons: string[],
): Column<SkippedDep>[] {
  return [
    {
      label: "Dependency",
      sort: (r) => r.dep.name,
      render: (r) => (
        <span class="with-icon">
          <DatasourceIcon datasource={r.dep.datasource} />
          <a href={href.package(packageId(r.dep))}>
            <DepName dep={r.dep} />
          </a>
          <Occurrences dep={r.dep} />
        </span>
      ),
    },
    { label: "Current", sort: (r) => r.dep.currentValue, render: (r) => <CurrentVersion dep={r.dep} /> },
    {
      label: "Reason",
      info: skipReasonsInfo(reasons),
      sort: (r) => r.dep.skipReason,
      render: (r) => <SkipBadge reason={r.dep.skipReason} />,
    },
    { label: "Repository", sort: (r) => r.repo, render: (r) => <RepoLink name={r.repo} report={report} /> },
    {
      label: "File",
      sort: (r) => r.packageFile,
      render: (r) => {
        const url = fileUrl(r);
        return (
          <div class="file-cell">
            {url && <FileLink href={url} />}
            <code>{r.packageFile}</code>
            <div class="file-meta">{[r.manager, r.dep.depType].filter(Boolean).join(" · ")}</div>
          </div>
        );
      },
    },
  ];
}

const optionCounts = (values: string[]) => {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([value, count]) => ({ value, count }));
};

export function SkippedView({ data, filter }: { data: ReportData; filter: SkippedFilter }) {
  const all = useMemo(() => skippedDeps(data.repositories), [data]);
  const fileUrl = useMemo(() => {
    const repos = new Map(data.repositories.map((r) => [r.name, r]));
    return (ref: SkippedDep) => {
      const repo = repos.get(ref.repo);
      return repo && platformLinks(repo, data.platformUrl)?.file(ref.packageFile, repo.defaultBranch);
    };
  }, [data]);
  const reasonOptions = useMemo(() => optionCounts(all.map((r) => r.dep.skipReason)), [all]);
  const tableColumns = useMemo(
    () =>
      columns(
        data,
        fileUrl,
        reasonOptions.map((o) => o.value),
      ),
    [data, fileUrl, reasonOptions],
  );
  const iconOf = useMemo(() => {
    const datasources = managerDatasources(data.repositories);
    return (manager: string) => <DatasourceIcon datasource={datasources.get(manager) || undefined} />;
  }, [data]);

  // Same as the packages page: filter as you type, follow the hash once typing pauses.
  const [query, setQuery] = useState(filter.query);
  const pending = useRef<number | undefined>(undefined);
  useEffect(() => setQuery(filter.query), [filter.query]);
  useEffect(() => () => clearTimeout(pending.current), []);
  const update = (next: Partial<SkippedFilter>) => {
    clearTimeout(pending.current);
    replaceHash(href.skipped({ ...filter, query, ...next }));
  };
  const search = (value: string) => {
    setQuery(value);
    clearTimeout(pending.current);
    pending.current = window.setTimeout(() => update({ query: value }), SEARCH_DELAY_MS);
  };

  const current = { ...filter, query };
  const filtering =
    Boolean(query.trim()) ||
    filter.includeConfigured ||
    [filter.reasons, filter.managers, filter.repos].some((list) => list.length > 0);
  const shown = all.filter((ref) => matchesSkipped(ref, current));
  // The matrix shows the same scope as the table, but across every reason and manager.
  const matrix = skipMatrix(all.filter((ref) => matchesSkipped(ref, { ...current, reasons: [], managers: [] })));
  const configuredCount = all.filter((r) => CONFIGURED_SKIP_REASONS.includes(r.dep.skipReason)).length;

  return (
    <>
      <h1>Skipped dependencies</h1>
      <p class="muted">
        Dependencies Renovate found but does not update, and why. Pick a cell to see where a manager's skips come from.
      </p>
      {all.length === 0 ? (
        <EmptyState>Renovate skipped no dependencies.</EmptyState>
      ) : (
        <>
          <SkipMatrixTable matrix={matrix} filter={filter} iconOf={iconOf} />
          <div class="toolbar toolbar-crowded">
            <input
              type="search"
              placeholder="Search name, value, file or repository"
              value={query}
              onInput={(e) => search(e.currentTarget.value)}
              aria-label="Search skipped dependencies"
            />
            <span class="muted">
              {shown.length} of {all.length}
            </span>
            <div class="toolbar-end">
              {filtering && (
                <ClearFilters
                  onClear={() => {
                    setQuery("");
                    update(NO_SKIPPED_FILTER);
                  }}
                />
              )}
              {configuredCount > 0 && filter.reasons.length === 0 && (
                <label class="filter-chip" title="Skipped because the config disables or ignores them">
                  <input
                    type="checkbox"
                    checked={filter.includeConfigured}
                    onChange={(e) => update({ includeConfigured: e.currentTarget.checked })}
                  />
                  Disabled or ignored <span class="count">{configuredCount}</span>
                </label>
              )}
              <FilterPicker
                label="Reason"
                options={reasonOptions}
                selected={filter.reasons}
                onChange={(reasons) => update({ reasons })}
              />
              <FilterPicker
                label="Manager"
                options={optionCounts(all.map((r) => r.manager)).map((o) => ({ ...o, icon: iconOf(o.value) }))}
                selected={filter.managers}
                onChange={(managers) => update({ managers })}
              />
              <FilterPicker
                label="Repository"
                options={optionCounts(all.map((r) => r.repo))}
                selected={filter.repos}
                onChange={(repos) => update({ repos })}
              />
            </div>
          </div>
          <SortableTable
            columns={tableColumns}
            rows={shown}
            rowKey={(r) =>
              `${r.repo}\0${r.manager}\0${r.packageFile}\0${r.dep.depType}\0${r.dep.name}\0${r.dep.currentValue}`
            }
            initialSort={{ column: 2, desc: false }}
            empty="No skipped dependencies match this filter."
          />
        </>
      )}
    </>
  );
}

function SkipMatrixTable({
  matrix,
  filter,
  iconOf,
}: {
  matrix: ReturnType<typeof skipMatrix>;
  filter: SkippedFilter;
  iconOf: (manager: string) => ComponentChildren;
}) {
  if (matrix.managers.length === 0) return null;
  const only = (list: string[], value: string) => list.length === 1 && list[0] === value;
  const link = (next: Partial<SkippedFilter>) => href.skipped({ ...filter, ...next });
  return (
    <div class="table-wrap skip-matrix">
      <table>
        <thead>
          <tr>
            <th scope="col">Manager</th>
            {matrix.reasons.map((reason) => (
              <th key={reason} scope="col" class={`num ${only(filter.reasons, reason) ? "selected" : ""}`}>
                <a href={link({ reasons: [reason], managers: [] })} class="skip-reason-link">
                  <SkipBadge reason={reason} />
                </a>
              </th>
            ))}
            <th scope="col" class="num">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {matrix.managers.map((manager) => (
            <tr key={manager}>
              <th scope="row" class={only(filter.managers, manager) ? "selected" : undefined}>
                <a href={link({ managers: [manager], reasons: [] })} class="with-icon">
                  {iconOf(manager)}
                  {manager}
                </a>
              </th>
              {matrix.reasons.map((reason) => {
                const n = matrix.count(manager, reason);
                const selected = only(filter.managers, manager) && only(filter.reasons, reason);
                return (
                  <td
                    key={reason}
                    class={`num ${selected ? "selected" : ""}`}
                    // Shading grows with the count, so the biggest sources of skips stand out.
                    style={n ? { "--heat": Math.max(0.08, n / matrix.max) } : undefined}
                  >
                    {n ? <a href={link({ managers: [manager], reasons: [reason] })}>{n}</a> : <Count value={0} />}
                  </td>
                );
              })}
              <td class="num">
                <Count value={matrix.managerTotal(manager)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
