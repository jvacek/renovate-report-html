import { describe, expect, it } from "vitest";
import { badgeFiles, problemsBadge, renderBadge, textWidth, updatesBadge } from "../src/report/badges.ts";
import type { Dep, Problem, ReportData, Repository } from "../src/report/data.ts";

const dep = (...updateTypes: string[]): Dep =>
  ({ name: "d", warnings: [], updates: updateTypes.map((updateType) => ({ updateType })) }) as Dep;

const repo = (name: string, deps: Dep[] = [], problems: Problem[] = []): Repository => ({
  name,
  problems,
  branches: [],
  managers: [{ name: "npm", packageFiles: [{ path: "package.json", deps }] }],
});

const problem = (level: number): Problem => ({ level, message: "m", context: {}, payloads: [] });

const report = (repositories: Repository[]): ReportData => ({
  version: 1,
  title: "t",
  generatedAt: "2026-01-01T00:00:00.000Z",
  problems: [],
  repositories,
});

describe("updatesBadge", () => {
  it.each([
    [[], "up to date", "#4c1"],
    [[dep("patch")], "1 update", "#007ec6"],
    [[dep("digest"), dep("lockFileMaintenance")], "2 updates", "#007ec6"],
    [[dep("patch", "minor")], "2 updates", "#dfb317"],
    [[dep("minor"), dep("major")], "2 updates", "#e05d44"],
  ])("%j -> %s", (deps, message, color) => {
    expect(updatesBadge(repo("r", deps))).toEqual({ label: "renovate", message, color });
  });
});

describe("problemsBadge", () => {
  it.each([
    [[], "no problems", "#4c1"],
    [[problem(40)], "1 problem", "#fe7d37"],
    [[problem(40), problem(50)], "2 problems", "#e05d44"],
  ])("%j -> %s", (problems, message, color) => {
    expect(problemsBadge(problems)).toEqual({ label: "renovate", message, color });
  });
});

describe("textWidth", () => {
  it("measures like shields.io: floored, then up to odd", () => {
    expect(textWidth("renovate")).toBe(49);
    expect(textWidth("3 updates")).toBe(55);
  });

  it("gives characters outside ASCII room", () => {
    expect(textWidth("é")).toBe(11);
  });
});

describe("renderBadge", () => {
  it("lays out the badge as shields.io does", () => {
    const svg = renderBadge({ label: "renovate", message: "3 updates", color: "#e05d44" });
    expect(svg).toContain('width="124" height="20"');
    expect(svg).toContain('<rect x="59" width="65" height="20" fill="#e05d44"/>');
    expect(svg).toContain('x="305" transform="scale(.1)" textLength="490"');
    expect(svg).toContain('x="905" transform="scale(.1)" textLength="550"');
  });

  it("escapes text", () => {
    const svg = renderBadge({ label: "a<b", message: '"&"', color: "#4c1" });
    expect(svg).toContain('aria-label="a&lt;b: &quot;&amp;&quot;"');
    expect(svg).not.toContain("a<b");
  });
});

describe("badgeFiles", () => {
  it("writes the run's problems badge and two badges per repository under its path", () => {
    const { files, warnings } = badgeFiles(report([repo("group/sub/app")]));
    expect(warnings).toEqual([]);
    expect(files.map((f) => f.path)).toEqual([
      "badges/problems.svg",
      "badges/group/sub/app/updates.svg",
      "badges/group/sub/app/problems.svg",
    ]);
  });

  it("counts the run's own problems and every repository's in the run's badge", () => {
    const data = { ...report([repo("a", [], [problem(40)]), repo("b", [], [problem(50)])]), problems: [problem(40)] };
    const [run] = badgeFiles(data).files;
    expect(run?.svg).toContain('aria-label="renovate: 3 problems"');
    expect(run?.svg).toContain('fill="#e05d44"');
  });

  it.each(["../x", "a/./b", "a//b", "/abs", "a\\b", "", "problems.svg"])("skips %j with a warning", (name) => {
    const { files, warnings } = badgeFiles(report([repo(name)]));
    expect(files.map((f) => f.path)).toEqual(["badges/problems.svg"]);
    expect(warnings).toHaveLength(1);
  });
});
