#!/usr/bin/env node
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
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
  async writePage(dir, html) {
    const outDir = resolve(dir);
    const file = join(outDir, "index.html");
    await mkdir(outDir, { recursive: true });
    await writeFile(file, html);
    return file;
  },
  out: (line) => console.log(line),
  err: (line) => console.error(line),
};

run(process.argv.slice(2), host, template).then((code) => {
  process.exitCode = code;
});
