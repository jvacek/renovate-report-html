#!/usr/bin/env node
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
// Inlined by tsdown, so dist/cli.mjs needs no files next to it. `vite build` writes it first.
import template from "../dist/viewer/index.html" with { type: "text" };
import { type Host, run } from "./cli/run.ts";

const host: Host = {
  readText: (path) => readFile(path, "utf8"),
  readBytes: (dir, file) => readFile(join(dir, file)),
  async listFiles(dir) {
    const entries = await readdir(dir, { recursive: true, withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join("/"));
  },
  async writeFile(dir, file, text) {
    const path = join(resolve(dir), file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
    return path;
  },
  out: (line) => console.log(line),
  err: (line) => console.error(line),
};

run(process.argv.slice(2), host, template).then((code) => {
  process.exitCode = code;
});
