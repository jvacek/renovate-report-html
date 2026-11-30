import { describe, expect, it } from "vitest";
import { skipKind } from "../src/report/skipped.ts";

describe("skip reasons", () => {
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
});
