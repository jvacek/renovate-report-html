#!/usr/bin/env node
// Runs the Node CLI (dist/cli.mjs) and a standalone binary on the same inputs and fails on any
// difference in exit code, stdout, stderr or the written page. Catches what the binary's JS engine
// does differently from Node, such as a missing built-in that a `catch` would quietly swallow.
//
// Usage: node scripts/check-binary.mjs <binary>   (after `pnpm build` and the cargo build)
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [binary] = process.argv.slice(2);
if (!binary) {
  console.error("Usage: node scripts/check-binary.mjs <binary>");
  process.exit(2);
}
const root = resolve(import.meta.dirname, "..");
const runners = {
  node: [process.execPath, join(root, "dist/cli.mjs")],
  binary: [resolve(binary)],
};

const work = realpathSync(mkdtempSync(join(tmpdir(), "renovate-report-html-parity-")));
const input = (name, content) => {
  const path = join(work, "inputs", name);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
  return path;
};

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const dep = (name, extra = {}) => ({ depName: name, currentValue: "1.0.0", datasource: "npm", updates: [], ...extra });
// Names whose order differs between collations, and links Node and the binary must judge alike.
const tricky = input(
  "tricky.json",
  JSON.stringify({
    repositories: Object.fromEntries(
      [
        "zeta",
        "Alpha",
        "alpha",
        "_infra",
        "Ärger",
        "group/Sub/app",
        "group/sub/app",
        "beta-10",
        "beta-2",
        "../escape",
      ].map((name) => [
        name,
        {
          packageFiles: {
            npm: [
              {
                packageFile: "package.json",
                deps: [
                  dep("ok", { sourceUrl: "https://github.com/a/b", homepage: "HTTP://EXAMPLE.COM" }),
                  dep("bad", {
                    sourceUrl: "javascript:alert(1)",
                    homepage: "not a url",
                    changelogUrl: " https://x.com ",
                  }),
                ],
              },
            ],
            dockerfile: [],
            "github-actions": [],
          },
        },
      ]),
    ),
  }),
);
input("icons/group.png", PNG);
input("icons/group/sub/app.webp", Buffer.from("RIFF\0\0\0\0WEBP"));
input("icons/zeta.txt", "not an image");
input("icons/Alpha.png", Buffer.concat([PNG, Buffer.alloc(60 * 1024)]));
// Node's recursive readdir doesn't list symlinks; the binary must skip them too.
symlinkSync(join(work, "inputs/icons/group.png"), join(work, "inputs/icons/_infra.png"));
const icons = join(work, "inputs/icons");

const fixtures = readdirSync(join(root, "fixtures"))
  .filter((name) => name.endsWith(".json"))
  .map((name) => join(root, "fixtures", name));

/** [name, argv, options]. `jsonError` compares only up to the engine's own JSON.parse message. */
const cases = [
  ...fixtures.map((path) => [path.slice(root.length + 1), [path, "-o", "out", "--title", "Parity <check>"]]),
  [
    "self-hosted endpoint",
    [fixtures.find((p) => p.includes("gitlab")), "--endpoint", "https://git.example.com/api/v4/"],
  ],
  ["collation and links", [tricky, "-o", "a/../b/./out"]],
  ["icons", [tricky, "--icons", icons]],
  ["badges", [tricky, "--badges", "-o", "a/../site"]],
  ["badges for a fixture", [fixtures.find((p) => p.includes("gitlab-report-full")), "--badges", "-o", "out"]],
  ["help", ["--help"]],
  ["no arguments", []],
  ["two inputs", [tricky, tricky]],
  ["unknown option", [tricky, "--nope"]],
  ["missing value", [tricky, "-o"]],
  ["bad endpoint", [tricky, "--endpoint", "ftp://x"]],
  ["missing file", ["missing.json"]],
  ["directory as input", [icons]],
  ["missing icons dir", [tricky, "--icons", "missing"]],
  ["not a report", [input("array.json", "[]")]],
  ["schema error", [input("bad.json", '{"repositories":{"a":{"packageFiles":5}}}')]],
  ["invalid JSON", [input("broken.json", "{")], { jsonError: true }],
];

function runCase(runner, argv) {
  const cwd = join(work, "runs", runner, String(cases.findIndex(([, a]) => a === argv)));
  mkdirSync(cwd, { recursive: true });
  const [command, ...prefix] = runners[runner];
  const result = spawnSync(command, [...prefix, ...argv], { cwd, encoding: "utf8" });
  if (result.error) throw result.error;
  const clean = (text) => text.replaceAll(cwd, "<cwd>");
  const o = argv.indexOf("-o");
  const out = join(cwd, (o !== -1 && argv[o + 1]) || ".");
  let page;
  try {
    page = readFileSync(join(out, "index.html"), "utf8").replace(/"generatedAt":"[^"]*"/, '"generatedAt":""');
  } catch {
    page = undefined;
  }
  // Every other file written, by path, as one string to compare.
  const files = readdirSync(cwd, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== "index.html")
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((path) => `${path.slice(cwd.length)}\n${readFileSync(path, "utf8")}`)
    .join("\n");
  return { status: result.status, stdout: clean(result.stdout), stderr: clean(result.stderr), page, files };
}

let failures = 0;
for (const [name, argv, options = {}] of cases) {
  const expected = runCase("node", argv);
  const actual = runCase("binary", argv);
  if (options.jsonError) {
    for (const r of [expected, actual]) r.stderr = r.stderr.replace(/(is not valid JSON: ).*/s, "$1…");
  }
  const diffs = ["status", "stdout", "stderr", "page", "files"].filter((key) => expected[key] !== actual[key]);
  if (diffs.length === 0) {
    console.log(`ok    ${name} (exit ${expected.status})`);
    continue;
  }
  failures++;
  console.log(`FAIL  ${name}: ${diffs.join(", ")} differ`);
  for (const key of diffs) {
    if (key === "page" || key === "files") {
      const [a = "", b = ""] = [expected[key], actual[key]];
      let i = 0;
      while (i < a.length && a[i] === b[i]) i++;
      console.log(
        `  ${key} first differs at ${i}:\n    node:   ${a.slice(i - 80, i + 80)}\n    binary: ${b.slice(i - 80, i + 80)}`,
      );
    } else {
      console.log(`  node:   ${JSON.stringify(expected[key])}\n  binary: ${JSON.stringify(actual[key])}`);
    }
  }
}

rmSync(work, { recursive: true, force: true });
console.log(failures ? `\n${failures} of ${cases.length} cases differ` : `\nAll ${cases.length} cases match`);
process.exitCode = failures ? 1 : 0;
