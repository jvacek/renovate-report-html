import { describe, expect, it } from "vitest";
import {
  managerDatasources,
  matchesSkipped,
  NO_SKIPPED_FILTER,
  skipKind,
  skipMatrix,
  skippedDeps,
} from "../src/report/skipped.ts";
import { lookupData } from "./helpers.ts";

const skipped = () => skippedDeps(lookupData().repositories);
const shown = (filter: Partial<typeof NO_SKIPPED_FILTER>) =>
  skipped().filter((ref) => matchesSkipped(ref, { ...NO_SKIPPED_FILTER, ...filter }));

describe("skipped deps", () => {
  it("lists only deps with a skip reason", () => {
    expect(skipped().length).toBeGreaterThan(0);
    expect(skipped().every((ref) => ref.dep.skipReason)).toBe(true);
  });

  it("hides skips the config asked for unless included or picked", () => {
    expect(shown({}).some((r) => r.dep.skipReason === "disabled")).toBe(false);
    expect(shown({ includeConfigured: true }).some((r) => r.dep.skipReason === "disabled")).toBe(true);
    expect(shown({ reasons: ["disabled"] }).every((r) => r.dep.skipReason === "disabled")).toBe(true);
    expect(shown({ reasons: ["disabled"] }).length).toBeGreaterThan(0);
  });

  it("filters by manager, repository and search", () => {
    const rows = shown({ managers: ["dockerfile"], reasons: ["invalid-value"] });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.manager === "dockerfile" && r.dep.skipReason === "invalid-value")).toBe(true);
    expect(shown({ repos: ["pallets/flask"] }).every((r) => r.repo === "pallets/flask")).toBe(true);
    expect(shown({ query: "pyproject.toml" }).every((r) => r.packageFile.endsWith("pyproject.toml"))).toBe(true);
  });

  it("counts skips by manager and reason, largest first", () => {
    const refs = skipped();
    const matrix = skipMatrix(refs);
    expect(matrix.managers[0]).toBe("gomod");
    const total = matrix.managers.reduce((n, m) => n + matrix.managerTotal(m), 0);
    expect(total).toBe(refs.length);
    const cells = matrix.managers.flatMap((m) => matrix.reasons.map((r) => matrix.count(m, r)));
    expect(cells.reduce((a, b) => a + b, 0)).toBe(refs.length);
    expect(matrix.count("gomod", "nope")).toBe(0);
  });

  it.each([
    ["contains-variable", "fix"],
    ["invalid-value", "fix"],
    ["invalid-sha256", "fix"],
    ["disabled", "config"],
    ["package-rules", "config"],
    ["malicious-version-in-use", "security"],
    ["local-dependency", "unsupported"],
  ])("sorts %s as %s", (reason, kind) => {
    expect(skipKind(reason)).toBe(kind);
  });

  it("gives each manager a datasource, its own where known and else its most used", () => {
    const datasources = managerDatasources(lookupData().repositories);
    // Dockerfiles here list more apt packages than images.
    expect(datasources.get("dockerfile")).toBe("docker");
    expect(datasources.has("renovate-config")).toBe(false);
    expect(datasources.get("gomod")).toBe("go");
    expect(datasources.get("pep621")).toBe("pypi");
  });
});
