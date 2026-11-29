import { describe, expect, it } from "vitest";
import { parseArgs } from "../src/cli/args.ts";

const spec = {
  output: { type: "string", short: "o" },
  icons: { type: "string" },
  help: { type: "boolean", short: "h" },
} as const;

const parse = (...argv: string[]) => parseArgs(argv, spec);

describe("parseArgs", () => {
  it("reads string options in every spelling", () => {
    for (const argv of [["--output", "x"], ["--output=x"], ["-o", "x"], ["-ox"]]) {
      expect(parse(...argv).values).toEqual({ output: "x" });
    }
  });

  it("keeps values that look like options or contain =", () => {
    expect(parse("-o", "-h").values).toEqual({ output: "-h" });
    expect(parse("--output=a=b").values).toEqual({ output: "a=b" });
    expect(parse("--output=").values).toEqual({ output: "" });
  });

  it("collects positionals, including a lone dash and everything after --", () => {
    expect(parse("a.json", "-", "-h", "--", "-o", "b")).toEqual({
      values: { help: true },
      positionals: ["a.json", "-", "-o", "b"],
    });
  });

  it("lets the last of a repeated option win", () => {
    expect(parse("-o", "a", "--output", "b").values).toEqual({ output: "b" });
  });

  it.each([
    [["--nope"], "unknown option --nope"],
    [["-x"], "unknown option -x"],
    [["--output"], "--output needs a value"],
    [["-o"], "-o needs a value"],
    [["--help=yes"], "--help does not take a value"],
    [["--toString"], "unknown option --toString"],
  ])("rejects %j", (argv, message) => {
    expect(() => parse(...argv)).toThrow(message);
  });
});
