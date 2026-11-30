import { useEffect, useState } from "preact/hooks";
import { NO_SKIPPED_FILTER, type SkippedFilter } from "../report/skipped.ts";

/** Hash routes, so every view has a link and works when opened from file://. */
export type Route =
  | { name: "overview" }
  | ({ name: "repos" } & SearchFilter)
  | ({ name: "repo"; repo: string } & RepoFilter)
  | ({ name: "packages" } & PackageFilter)
  | { name: "package"; id: string }
  | ({ name: "skipped" } & SkippedFilter)
  | { name: "problems" }
  | ({ name: "changes" } & SearchFilter)
  | { name: "notFound"; path: string };

/** What a page's toolbar filters by. Each page keeps it in the hash, so links and the back button keep it. */
export interface SearchFilter {
  query: string;
}

export interface PackageFilter extends SearchFilter {
  /** Datasources to show; empty means all. */
  datasources: string[];
}

export interface RepoFilter extends SearchFilter {
  onlyUpdates: boolean;
  /** Skip reasons to show; empty means all dependencies. */
  skipReasons: string[];
}

export const NO_SEARCH_FILTER: SearchFilter = { query: "" };
export const NO_PACKAGE_FILTER: PackageFilter = { query: "", datasources: [] };
export const NO_REPO_FILTER: RepoFilter = { query: "", onlyUpdates: false, skipReasons: [] };

/** Whether `filter` differs from `none`, its unfiltered state. A blank query counts as none. */
export function isFiltered<F extends SearchFilter>(filter: F, none: F): boolean {
  return Object.keys(none).some((key) => {
    const value = filter[key as keyof F];
    const empty = none[key as keyof F];
    if (key === "query") return filter.query.trim() !== none.query.trim();
    if (Array.isArray(value) && Array.isArray(empty)) return value.join(",") !== empty.join(",");
    return value !== empty;
  });
}

/** Undefined for a malformed escape such as `%E0`, which a hand-edited or truncated link can have. */
function decode(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
}

export function parseHash(hash: string): Route {
  const [path = "", search = ""] = hash.replace(/^#\/?/, "").split("?");
  const [section, ...rest] = path.split("/");
  const param = decode(rest.join("/"));
  if (param === undefined) return { name: "notFound", path };
  const params = new URLSearchParams(search);
  switch (section) {
    case "":
      return { name: "overview" };
    case "repos":
      return { name: "repos", query: params.get("q") ?? "" };
    case "repo":
      return param
        ? {
            name: "repo",
            repo: param,
            query: params.get("q") ?? "",
            onlyUpdates: params.get("updates") === "1",
            skipReasons: list(params, "skip"),
          }
        : { name: "repos", ...NO_SEARCH_FILTER };
    case "packages":
      return {
        name: "packages",
        query: params.get("q") ?? "",
        datasources: list(params, "ds"),
      };
    case "package":
      return param ? { name: "package", id: param } : { name: "packages", ...NO_PACKAGE_FILTER };
    case "skipped":
      return {
        name: "skipped",
        query: params.get("q") ?? "",
        reasons: list(params, "reason"),
        managers: list(params, "manager"),
        repos: list(params, "repo"),
        includeConfigured: params.get("all") === "1",
      };
    case "problems":
      return { name: "problems" };
    case "changes":
      return { name: "changes", query: params.get("q") ?? "" };
    default:
      return { name: "notFound", path };
  }
}

const list = (params: URLSearchParams, key: string) => (params.get(key) ?? "").split(",").filter(Boolean);

/** Commas stay readable: they separate list values and never occur inside one. */
function withSearch(path: string, params: URLSearchParams): string {
  const search = params.toString().replaceAll("%2C", ",");
  return search ? `${path}?${search}` : path;
}

export const href = {
  overview: () => "#/",
  repos: ({ query }: SearchFilter = NO_SEARCH_FILTER) =>
    withSearch("#/repos", new URLSearchParams(query ? { q: query } : {})),
  repo: (name: string, filter: Partial<RepoFilter> = {}) => {
    const { query, onlyUpdates, skipReasons } = { ...NO_REPO_FILTER, ...filter };
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (onlyUpdates) params.set("updates", "1");
    if (skipReasons.length) params.set("skip", skipReasons.join(","));
    return withSearch(`#/repo/${encodeURIComponent(name)}`, params);
  },
  packages: (filter: Partial<PackageFilter> = {}) => {
    const { query, datasources } = { ...NO_PACKAGE_FILTER, ...filter };
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (datasources.length) params.set("ds", datasources.join(","));
    return withSearch("#/packages", params);
  },
  package: (id: string) => `#/package/${encodeURIComponent(id)}`,
  skipped: (filter: Partial<SkippedFilter> = {}) => {
    const { query, reasons, managers, repos, includeConfigured } = { ...NO_SKIPPED_FILTER, ...filter };
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (reasons.length) params.set("reason", reasons.join(","));
    if (managers.length) params.set("manager", managers.join(","));
    if (repos.length) params.set("repo", repos.join(","));
    if (includeConfigured) params.set("all", "1");
    return withSearch("#/skipped", params);
  },
  problems: () => "#/problems",
  changes: ({ query }: SearchFilter = NO_SEARCH_FILTER) =>
    withSearch("#/changes", new URLSearchParams(query ? { q: query } : {})),
};

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const onChange = () => {
      const next = parseHash(location.hash);
      setRoute((prev) => {
        // Filtering updates the hash; don't jump to the top for that.
        if (prev.name !== next.name) window.scrollTo(0, 0);
        return next;
      });
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

/** Update the hash without adding a history entry (used for filters, so typing doesn't fill the history). */
export function replaceHash(hash: string): void {
  try {
    history.replaceState(null, "", hash);
  } catch {
    // Safari throws past 100 calls in 30 seconds. Drop this update rather than break the caller.
    return;
  }
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
