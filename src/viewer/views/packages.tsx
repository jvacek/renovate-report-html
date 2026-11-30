import { useMemo } from "preact/hooks";
import { countValues, type PackageUsage, type VersionCount, versionCounts } from "../../report/stats.ts";
import { Age, ageInfo, type Column, Count, DepName, FilterPicker, SortableTable } from "../components.tsx";
import { DatasourceIcon } from "../datasource-icon.tsx";
import { href, NO_PACKAGE_FILTER, type PackageFilter } from "../router.ts";
import { Toolbar, useFilter } from "../toolbar.tsx";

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
  const datasourceOptions = useMemo(() => countValues(packages.map((p) => p.datasource ?? "unknown")), [packages]);
  const f = useFilter(filter, href.packages, NO_PACKAGE_FILTER);
  const { query, datasources } = f.current;
  const needle = query.trim().toLowerCase();
  const filtered = rows.filter(
    ({ usage }) =>
      (datasources.length === 0 || datasources.includes(usage.datasource ?? "unknown")) &&
      (!needle || usage.name.toLowerCase().includes(needle)),
  );

  return (
    <>
      <h1>Packages</h1>
      <p class="muted">Every package across all repositories, with the versions each repository is on.</p>
      <Toolbar filter={f} placeholder="Filter packages" shown={filtered.length} total={packages.length} autoFocus>
        <FilterPicker
          label="Datasource"
          options={datasourceOptions.map((o) => ({
            ...o,
            icon: <DatasourceIcon datasource={o.value === "unknown" ? undefined : o.value} />,
          }))}
          selected={datasources}
          onChange={(datasources) => f.update({ datasources })}
        />
      </Toolbar>
      <SortableTable
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.usage.id}
        initialSort={{ column: 2, desc: true }}
        empty="No packages match this filter."
      />
    </>
  );
}
