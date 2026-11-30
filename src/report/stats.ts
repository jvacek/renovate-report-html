/** Aggregations over ReportData. Pure functions shared by the viewer and tests. */
import type { Dep, ReportData, Repository, Update } from "./data.ts";

export interface DepRef {
  repo: string;
  manager: string;
  packageFile: string;
  dep: Dep;
}

export function* allDeps(repos: Repository[]): Generator<DepRef> {
  for (const repo of repos) {
    for (const manager of repo.managers) {
      for (const file of manager.packageFiles) {
        for (const dep of file.deps) {
          yield {
            repo: repo.name,
            manager: manager.name,
            packageFile: file.path,
            dep,
          };
        }
      }
    }
  }
}

export function updateTypeOf(update: { updateType?: string }): string {
  return update.updateType ?? "unknown";
}

/** Renovate tidying its own setup rather than moving to new code: counted together as "other". */
export const HOUSEKEEPING_UPDATE_TYPES = ["pin", "pinDigest", "lockFileMaintenance", "bump"];

/** The count slot an update type falls in: its own, or "other" for housekeeping types. */
export function updateTypeSlot(type: string): string {
  return HOUSEKEEPING_UPDATE_TYPES.includes(type) ? "other" : type;
}

/** Counts per update type, regrouped by slot. */
export function countsBySlot(counts: Record<string, number>): Record<string, number> {
  const bySlot: Record<string, number> = {};
  for (const [type, n] of Object.entries(counts)) increment(bySlot, updateTypeSlot(type), n);
  return bySlot;
}

/** Dependency counts across a set of repositories. */
export interface DepStats {
  deps: number;
  depsWithUpdates: number;
  updates: number;
  updatesByType: Record<string, number>;
  skipped: number;
  skippedByReason: Record<string, number>;
  /** Age of the oldest version in use. */
  oldestAgeInDays?: number;
}

export function depStats(repos: Repository[]): DepStats {
  const stats: DepStats = {
    deps: 0,
    depsWithUpdates: 0,
    updates: 0,
    updatesByType: {},
    skipped: 0,
    skippedByReason: {},
  };
  for (const { dep } of allDeps(repos)) {
    stats.deps++;
    if (dep.updates.length > 0) stats.depsWithUpdates++;
    stats.updates += dep.updates.length;
    for (const update of dep.updates) increment(stats.updatesByType, updateTypeOf(update));
    if (dep.skipReason) {
      stats.skipped++;
      increment(stats.skippedByReason, dep.skipReason);
    }
    const age = dep.currentVersionAgeInDays;
    if (age !== undefined && (stats.oldestAgeInDays === undefined || age > stats.oldestAgeInDays)) {
      stats.oldestAgeInDays = age;
    }
  }
  return stats;
}

export interface Summary extends DepStats {
  repositories: number;
  problems: number;
}

export function summarize(data: ReportData): Summary {
  return {
    ...depStats(data.repositories),
    repositories: data.repositories.length,
    problems: data.problems.length + data.repositories.reduce((n, r) => n + r.problems.length, 0),
  };
}

/** Add `by` to the count at `key`. */
export function increment(counts: Record<string, number>, key: string, by = 1): void {
  counts[key] = (counts[key] ?? 0) + by;
}

export interface PackageUsage {
  /** Stable id used in URLs: `datasource:packageName`. */
  id: string;
  name: string;
  datasource?: string;
  usages: DepRef[];
  repos: string[];
  /** Highest version any update proposes, if any. */
  latest?: string;
  maxAgeInDays?: number;
}

export function packageId(dep: Pick<Dep, "datasource" | "packageName" | "name">): string {
  return `${dep.datasource ?? "unknown"}:${dep.packageName ?? dep.name}`;
}

/** Group deps by package across repositories. Sorted by number of repos, then name. */
export function packageIndex(repos: Repository[]): PackageUsage[] {
  const byId = new Map<string, PackageUsage>();
  for (const ref of allDeps(repos)) {
    const id = packageId(ref.dep);
    let entry = byId.get(id);
    if (!entry) {
      entry = {
        id,
        name: ref.dep.packageName ?? ref.dep.name,
        datasource: ref.dep.datasource,
        usages: [],
        repos: [],
      };
      byId.set(id, entry);
    }
    entry.usages.push(ref);
    if (!entry.repos.includes(ref.repo)) entry.repos.push(ref.repo);
    const age = ref.dep.currentVersionAgeInDays;
    if (age !== undefined && (entry.maxAgeInDays === undefined || age > entry.maxAgeInDays)) {
      entry.maxAgeInDays = age;
    }
    for (const update of ref.dep.updates) {
      if (update.newVersion && (!entry.latest || compareVersions(update.newVersion, entry.latest) > 0)) {
        entry.latest = update.newVersion;
      }
    }
  }
  return [...byId.values()].sort((a, b) => b.repos.length - a.repos.length || a.name.localeCompare(b.name));
}

/** Loose numeric-aware comparison. Good enough for picking a display value, not for semver logic. */
export function compareVersions(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export type Staleness = "fresh" | "aging" | "stale" | "ancient" | "unknown";

/** Bucket a version age. Thresholds: under 3 months, under 1 year, under 2 years, older. */
export function staleness(ageInDays: number | undefined): Staleness {
  if (ageInDays === undefined) return "unknown";
  if (ageInDays < 90) return "fresh";
  if (ageInDays < 365) return "aging";
  if (ageInDays < 730) return "stale";
  return "ancient";
}

export interface VersionCount {
  version: string;
  /** Number of places on this version. Identical entries in one file count once. */
  uses: number;
  repos: string[];
  ageInDays?: number;
  /** Less common than the most used version and not the newest available one. */
  outlier: boolean;
}

/** The version a use is on, as shown and grouped in the package views. */
export function versionInUse(dep: Dep): string | undefined {
  return dep.currentVersion ?? dep.currentValue ?? dep.lockedVersion;
}

/** The newest version any use of the package is on. Undefined when all uses agree. */
export function newestInUse(usage: PackageUsage): string | undefined {
  const versions = [...new Set(usage.usages.map(({ dep }) => versionInUse(dep)).filter((v) => v !== undefined))];
  if (versions.length < 2) return undefined;
  return versions.reduce((a, b) => (compareVersions(b, a) > 0 ? b : a));
}

/** Whether a use is on an older version than the newest one in use elsewhere. */
export function isBehind(dep: Dep, newest: string | undefined): boolean {
  const version = versionInUse(dep);
  return newest !== undefined && version !== undefined && compareVersions(version, newest) < 0;
}

/** The versions a package is used at, most used first. */
export function versionCounts(usage: PackageUsage): VersionCount[] {
  const byVersion = new Map<string, VersionCount>();
  for (const { repo, dep } of usage.usages) {
    const version = versionInUse(dep);
    if (version === undefined) continue;
    let entry = byVersion.get(version);
    if (!entry) {
      entry = { version, uses: 0, repos: [], ageInDays: dep.currentVersionAgeInDays, outlier: false };
      byVersion.set(version, entry);
    }
    entry.uses++;
    if (!entry.repos.includes(repo)) entry.repos.push(repo);
  }
  const counts = [...byVersion.values()].sort((a, b) => b.uses - a.uses || compareVersions(b.version, a.version));
  const top = counts[0]?.uses ?? 0;
  for (const v of counts) {
    const isLatest = usage.latest !== undefined && compareVersions(v.version, usage.latest) >= 0;
    v.outlier = v.uses < top && !isLatest;
  }
  return counts;
}

/** How often each value occurs, most common first, then A to Z: the options of a filter menu. */
export function countValues(values: Iterable<string>): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([value, count]) => ({ value, count }));
}
