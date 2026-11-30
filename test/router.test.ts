import { describe, expect, it } from "vitest";
import { NO_SKIPPED_FILTER } from "../src/report/skipped.ts";
import { href, isFiltered, NO_PACKAGE_FILTER, parseHash } from "../src/viewer/router.ts";

describe("router", () => {
  it.each([
    ["", { name: "overview" }],
    ["#/", { name: "overview" }],
    ["#/repos", { name: "repos" }],
    ["#/repo/a%2Fb", { name: "repo", repo: "a/b" }],
    ["#/repo/", { name: "repos" }],
    ["#/packages", { name: "packages", query: "", datasources: [] }],
    ["#/package/npm%3A%40types%2Fnode", { name: "package", id: "npm:@types/node" }],
    ["#/changes", { name: "changes" }],
    ["#/nope", { name: "notFound", path: "nope" }],
    ["#/repo/%E0", { name: "notFound", path: "repo/%E0" }],
  ])("parses %s", (hash, route) => {
    expect(parseHash(hash)).toEqual(route);
  });

  it("round-trips the package filter", () => {
    const filter = { query: "actions/check", datasources: ["github-tags", "npm"] };
    const link = href.packages(filter);
    expect(link).toBe("#/packages?q=actions%2Fcheck&ds=github-tags,npm");
    expect(parseHash(link)).toEqual({ name: "packages", ...filter });
  });

  it("round-trips the skipped filter", () => {
    const filter = {
      query: "alpine",
      reasons: ["invalid-value"],
      managers: ["dockerfile", "gitlabci"],
      repos: ["group/project"],
      includeConfigured: true,
    };
    const link = href.skipped(filter);
    expect(link).toBe("#/skipped?q=alpine&reason=invalid-value&manager=dockerfile,gitlabci&repo=group%2Fproject&all=1");
    expect(parseHash(link)).toEqual({ name: "skipped", ...filter });
    expect(href.skipped()).toBe("#/skipped");
  });

  it("round-trips GitLab nested group paths", () => {
    expect(parseHash(href.repo("group/sub/project"))).toEqual({ name: "repo", repo: "group/sub/project" });
  });

  it("tells a filter apart from no filter", () => {
    expect(isFiltered({ ...NO_SKIPPED_FILTER, query: "  " }, NO_SKIPPED_FILTER)).toBe(false);
    expect(isFiltered({ ...NO_SKIPPED_FILTER, query: "a" }, NO_SKIPPED_FILTER)).toBe(true);
    expect(isFiltered({ ...NO_SKIPPED_FILTER, managers: ["npm"] }, NO_SKIPPED_FILTER)).toBe(true);
    expect(isFiltered({ ...NO_SKIPPED_FILTER, includeConfigured: true }, NO_SKIPPED_FILTER)).toBe(true);
    // Extra route fields, such as the route name, are not part of the filter.
    const route = { name: "packages", ...NO_PACKAGE_FILTER };
    expect(isFiltered(route, NO_PACKAGE_FILTER)).toBe(false);
  });

  it("links to the plain packages page without a filter", () => {
    expect(href.packages()).toBe("#/packages");
  });
});
