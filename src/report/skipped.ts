/** Skipped dependencies across repositories, for tracking down where skips come from. */
import type { Repository } from "./data.ts";
import { allDeps, type DepRef } from "./stats.ts";

/** Reasons that only mean the config asked for the skip, so they are hidden unless asked for. */
export const CONFIGURED_SKIP_REASONS = ["disabled", "ignored", "package-rules"];

/**
 * What a skip says about the dependency: `fix` usually means something in the file can be
 * changed so Renovate can update it, `config` that the config asked for it, `security` a
 * malicious version, and `unsupported` that Renovate cannot handle this kind of reference.
 */
export type SkipKind = "fix" | "config" | "security" | "unsupported";

const FIX_REASONS = [
  "contains-variable",
  "unspecified-version",
  "not-a-version",
  "version-placeholder",
  "name-placeholder",
  "missing-depname",
  "unversioned-reference",
];

export function skipKind(reason: string): SkipKind {
  if (CONFIGURED_SKIP_REASONS.includes(reason)) return "config";
  if (reason.startsWith("malicious-")) return "security";
  if (reason.startsWith("invalid-") || FIX_REASONS.includes(reason)) return "fix";
  return "unsupported";
}

/** Plain explanations of the reasons people meet most. Others show without one. */
export const SKIP_REASON_MEANINGS: Record<string, string> = {
  "unspecified-version": "No version is given, so there is nothing to update from",
  "invalid-value": "The value is not a version Renovate can update, such as latest or a bare image name",
  "invalid-version": "The version does not fit this package's versioning scheme",
  "contains-variable": "Uses a variable, so the real value is only known at build time",
  "not-a-version": "The value is not a version",
  "version-placeholder": "The version is a placeholder",
  "name-placeholder": "The name is a placeholder",
  "missing-depname": "Renovate could not tell which package this is",
  "unversioned-reference": "Points at a branch or similar instead of a version",
  disabled: "Turned off in the config",
  ignored: "Listed in ignoreDeps or ignorePaths",
  "package-rules": "Turned off by a package rule",
  "unsupported-datasource": "Renovate has no way to look this package up",
  "unsupported-version": "Renovate cannot read this kind of version",
  unsupported: "Renovate does not support this kind of reference",
  "unknown-registry": "Comes from a registry Renovate does not know",
  "local-dependency": "A local path, not a published package",
  "path-dependency": "A local path, not a published package",
  "file-dependency": "A local file, not a published package",
  "git-dependency": "Comes straight from a git repository",
  "internal-package": "Part of this repository",
  "lockfile-only": "Only in the lock file, not declared in a package file",
  "malicious-version-in-use": "The version in use is known to be malicious",
  "malicious-update-proposed": "A newer version is known to be malicious, so Renovate stays on this one",
};

export interface SkippedFilter {
  query: string;
  /** Each list empty means no filter on it. */
  reasons: string[];
  managers: string[];
  repos: string[];
  /** Also show reasons in CONFIGURED_SKIP_REASONS when no reason is picked. */
  includeConfigured: boolean;
}

export const NO_SKIPPED_FILTER: SkippedFilter = {
  query: "",
  reasons: [],
  managers: [],
  repos: [],
  includeConfigured: false,
};

export type SkippedDep = DepRef & { dep: { skipReason: string } };

export function skippedDeps(repos: Repository[]): SkippedDep[] {
  return [...allDeps(repos)].filter((ref): ref is SkippedDep => Boolean(ref.dep.skipReason));
}

/** Picking a configured reason shows it even with `includeConfigured` off. */
export function matchesSkipped(ref: SkippedDep, filter: SkippedFilter): boolean {
  const reason = ref.dep.skipReason;
  if (filter.reasons.length ? !filter.reasons.includes(reason) : !visibleByDefault(reason, filter)) return false;
  if (filter.managers.length && !filter.managers.includes(ref.manager)) return false;
  if (filter.repos.length && !filter.repos.includes(ref.repo)) return false;
  const needle = filter.query.trim().toLowerCase();
  if (!needle) return true;
  return [ref.dep.name, ref.dep.packageName, ref.dep.currentValue, ref.packageFile, ref.repo].some((v) =>
    v?.toLowerCase().includes(needle),
  );
}

const visibleByDefault = (reason: string, filter: SkippedFilter) =>
  filter.includeConfigured || !CONFIGURED_SKIP_REASONS.includes(reason);

export interface SkipMatrix {
  /** Most skips first. */
  managers: string[];
  reasons: string[];
  count: (manager: string, reason: string) => number;
  managerTotal: (manager: string) => number;
  /** The largest cell, to scale shading by. */
  max: number;
}

/** Skip counts by manager and reason. */
export function skipMatrix(refs: SkippedDep[]): SkipMatrix {
  const cells = new Map<string, number>();
  const byManager = new Map<string, number>();
  const byReason = new Map<string, number>();
  const bump = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const { manager, dep } of refs) {
    bump(cells, `${manager}\0${dep.skipReason}`);
    bump(byManager, manager);
    bump(byReason, dep.skipReason);
  }
  const ranked = (map: Map<string, number>) =>
    [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([key]) => key);
  return {
    managers: ranked(byManager),
    reasons: ranked(byReason),
    count: (manager, reason) => cells.get(`${manager}\0${reason}`) ?? 0,
    managerTotal: (manager) => byManager.get(manager) ?? 0,
    max: Math.max(0, ...cells.values()),
  };
}

/** Managers whose own datasource is clear, even when their files also list other kinds of package. */
const MANAGER_DATASOURCES: Record<string, string> = {
  dockerfile: "docker",
  "docker-compose": "docker",
  kubernetes: "docker",
  "helm-values": "docker",
  "github-actions": "github-tags",
  gitlabci: "gitlab-tags",
  "gitlabci-include": "gitlab-tags",
  gomod: "go",
  npm: "npm",
  pep621: "pypi",
  pip_requirements: "pypi",
  poetry: "pypi",
  pipenv: "pypi",
  cargo: "crate",
  bundler: "rubygems",
  nuget: "nuget",
  helmv3: "helm",
  terraform: "terraform-provider",
  nvm: "node-version",
  pyenv: "python-version",
};

/**
 * A datasource per manager, to borrow its icon: dockerfile gets Docker, gomod Go. Managers not
 * listed above get their most used datasource. Counts every dep, since skipped ones often have
 * no datasource.
 */
export function managerDatasources(repos: Repository[]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const { manager, dep } of allDeps(repos)) {
    if (!dep.datasource) continue;
    const byDatasource = counts.get(manager) ?? new Map<string, number>();
    byDatasource.set(dep.datasource, (byDatasource.get(dep.datasource) ?? 0) + 1);
    counts.set(manager, byDatasource);
  }
  return new Map(
    [...counts].map(([manager, byDatasource]) => [
      manager,
      MANAGER_DATASOURCES[manager] ??
        [...byDatasource].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ??
        "",
    ]),
  );
}
