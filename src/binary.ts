/**
 * Entry for the standalone binary: bundled into dist/binary/core.iife.js and run by QuickJS in rust/.
 * Rust provides `argv` and `native` (file access); everything else is the shared CLI.
 */
// QuickJS has no URL, and without it every package link would be silently dropped.
import "core-js/actual/url";
import template from "../dist/viewer/index.html" with { type: "text" };
import { type Host, run } from "./cli/run.ts";

/** Implemented in rust/src/main.rs. Failures throw `{ code, message }`, codes as in Node's fs. */
interface Native {
  readText(path: string): string;
  readBytes(path: string): Uint8Array;
  listFiles(dir: string): string[];
  writeFile(dir: string, file: string, text: string): string;
  out(line: string): void;
  err(line: string): void;
}

declare const native: Native;
declare const argv: string[];

const host: Host = {
  readText: async (path) => native.readText(path),
  readBytes: async (dir, file) => native.readBytes(`${dir}/${file}`),
  listFiles: async (dir) => native.listFiles(dir),
  writeFile: async (dir, file, text) => native.writeFile(dir, file, text),
  out: (line) => native.out(line),
  err: (line) => native.err(line),
};

(globalThis as { main?: () => Promise<number> }).main = () => run(argv, host, template);
