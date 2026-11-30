import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { type PackageUsage, type VersionCount, versionCounts } from "../../report/stats.ts";
import {
  Age,
  ageInfo,
  ClearFilters,
  type Column,
  Count,
  DepName,
  FilterPicker,
  SortableTable,
} from "../components.tsx";
import { DatasourceIcon } from "../datasource-icon.tsx";
import { href, type PackageFilter, replaceHash } from "../router.ts";

const SEARCH_DELAY_MS = 300;

interface PackageRow {
  usage: PackageUsage;
  versions: VersionCount[];
}

/** How many versions the table shows; the rest are on the package page. */
const SHOWN_VERSIONS = 3;

const usesTitle = (v: VersionCount) =>
  `${v.version}: ${v.uses} ${v.uses === 1 ? "use" : "uses"} in ${v.repos.join(", ")}`;

/** The most used versions with use counts, plus a bar of how all uses split across versions. */
function VersionChips({ versions, more }: { versions: VersionCount[]; more: string }) {
  const hidden = versions.length - SHOWN_VERSIONS;
  return (
    <div class="versions-cell">
      <span class="version-chips">
        {versions.slice(0, SHOWN_VERSIONS).map((v) => (
          <span key={v.version} class={`version-chip ${v.outlier ? "outlier" : ""}`} title={usesTitle(v)}>
            <span class="version">{v.version}</span>
            <span class="count">×{v.uses}</span>
          </span>
        ))}
        {hidden > 0 && (
          <a class="more-versions" href={more}>
            +{hidden} more
          </a>
        )}
      </span>
      {versions.length > 1 && (
        <span class="version-spread" aria-hidden="true">
          {versions.map((v) => (
            <span
              key={v.version}
              class={v.outlier ? "outlier" : ""}
              style={{ flexGrow: v.uses }}
              title={usesTitle(v)}
            />
          ))}
        </span>
      )}
    </div>
  );
}

const columns: Column<PackageRow>[] = [
  {
    label: "Package",
    sort: (r) => r.usage.name,
    render: (r) => (
      <span class="with-icon">
        <DatasourceIcon datasource={r.usage.datasource} />
        <a href={href.package(r.usage.id)}>
          {r.usage.usages[0]?.dep.unnamed ? <DepName dep={r.usage.usages[0].dep} /> : r.usage.name}
        </a>
      </span>
    ),
  },
  {
    label: "Datasource",
    sort: (r) => r.usage.datasource,
    render: (r) => <span class="muted">{r.usage.datasource}</span>,
  },
  {
    label: "Repos",
    class: "num",
    descFirst: true,
    sort: (r) => r.usage.repos.length,
    render: (r) => <Count value={r.usage.repos.length} />,
  },
  {
    label: "Uses",
    class: "num",
    descFirst: true,
    sort: (r) => r.usage.usages.length,
    render: (r) => <Count value={r.usage.usages.length} />,
  },
  {
    label: "Versions in use",
    descFirst: true,
    sort: (r) => r.versions.length,
    render: (r) => <VersionChips versions={r.versions} more={href.package(r.usage.id)} />,
  },
  { label: "Newest available", render: (r) => <span class="version">{r.usage.latest}</span> },
  {
    label: "Oldest in use",
    info: ageInfo,
    class: "num",
    descFirst: true,
    sort: (r) => r.usage.maxAgeInDays,
    render: (r) => <Age days={r.usage.maxAgeInDays} />,
  },
];

export function PackagesView({ packages, filter }: { packages: PackageUsage[]; filter: PackageFilter }) {
  const rows = useMemo(() => packages.map((usage) => ({ usage, versions: versionCounts(usage) })), [packages]);
  const datasourceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of packages) counts.set(p.datasource ?? "unknown", (counts.get(p.datasource ?? "unknown") ?? 0) + 1);
    // Alphabetical, so a datasource is easy to find; "unknown" goes last.
    return [...counts].sort(
      (a, b) => Number(a[0] === "unknown") - Number(b[0] === "unknown") || a[0].localeCompare(b[0]),
    );
  }, [packages]);

  // The search filters as you type, but the hash follows only once typing pauses: Safari throws
  // when a page calls history.replaceState more than 100 times in 30 seconds.
  const [query, setQuery] = useState(filter.query);
  const pending = useRef<number | undefined>(undefined);
  // Follow the hash when it changes from outside, such as the back button.
  useEffect(() => setQuery(filter.query), [filter.query]);
  // Leaving the page drops a pending update, so it can't pull the user back here.
  useEffect(() => () => clearTimeout(pending.current), []);
  const update = (next: Partial<PackageFilter>) => {
    clearTimeout(pending.current);
    replaceHash(href.packages({ ...filter, query, ...next }));
  };
  const search = (value: string) => {
    setQuery(value);
    clearTimeout(pending.current);
    pending.current = window.setTimeout(() => update({ query: value }), SEARCH_DELAY_MS);
  };

  const needle = query.trim().toLowerCase();
  const filtered = rows.filter(
    ({ usage }) =>
      (filter.datasources.length === 0 || filter.datasources.includes(usage.datasource ?? "unknown")) &&
      (!needle || usage.name.toLowerCase().includes(needle)),
  );

  return (
    <>
      <h1>Packages</h1>
      <p class="muted">Every package across all repositories, with the versions each repository is on.</p>
      <div class="toolbar">
        <input
          type="search"
          placeholder="Search packages"
          value={query}
          onInput={(e) => search(e.currentTarget.value)}
          aria-label="Search packages"
          // biome-ignore lint/a11y/noAutofocus: search is the point of this page
          autoFocus
        />
        <span class="muted">
          {filtered.length} of {packages.length}
        </span>
        <div class="toolbar-end">
          {(query.trim() || filter.datasources.length > 0) && (
            <ClearFilters
              onClear={() => {
                setQuery("");
                update({ query: "", datasources: [] });
              }}
            />
          )}
          <FilterPicker
            label="Datasource"
            options={datasourceCounts.map(([ds, count]) => ({
              value: ds,
              count,
              icon: <DatasourceIcon datasource={ds === "unknown" ? undefined : ds} />,
            }))}
            selected={filter.datasources}
            onChange={(datasources) => update({ datasources })}
          />
        </div>
      </div>
      <SortableTable
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.usage.id}
        initialSort={{ column: 2, desc: true }}
        empty="No packages match this search."
      />
    </>
  );
}
