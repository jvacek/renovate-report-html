import { defineConfig } from "tsdown";

// `vite build` writes the viewer template to dist/viewer first; both bundles inline it as text.
const shared = { clean: false, dts: false, loader: { ".html": "text" } } as const;

export default defineConfig([
  // The npm CLI. zod stays a dependency.
  { ...shared, entry: ["src/cli.ts"], outDir: "dist", format: "esm", platform: "node" },
  // The shared CLI for the standalone binary: one script with everything in it, embedded by rust/.
  {
    ...shared,
    entry: { core: "src/binary.ts" },
    outDir: "dist/binary",
    format: "iife",
    platform: "neutral",
    target: "es2022",
    minify: true,
    noExternal: [/./],
  },
]);
