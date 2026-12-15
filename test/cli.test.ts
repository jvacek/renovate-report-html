import { describe, expect, it } from "vitest";
import { type Host, run, USAGE } from "../src/cli/run.ts";
import { DATA_PLACEHOLDER } from "../src/report/render.ts";

const TEMPLATE = `<title>x</title><script id="report-data" type="application/json">${DATA_PLACEHOLDER}</script>`;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const REPORT = JSON.stringify({ repositories: { "group/app": { packageFiles: {} } } });

const notFound = () => Object.assign(new Error("ENOENT: from the host"), { code: "ENOENT" });

/** A host over an in-memory file system that records what the CLI prints and writes. */
function memoryHost(files: Record<string, string | Uint8Array>) {
  const out: string[] = [];
  const err: string[] = [];
  const pages: Record<string, string> = {};
  const written: Record<string, string> = {};
  const host: Host = {
    async readText(path) {
      const file = files[path];
      if (typeof file !== "string") throw notFound();
      return file;
    },
    async readBytes(dir, file) {
      const bytes = files[`${dir}/${file}`];
      if (!(bytes instanceof Uint8Array)) throw notFound();
      return bytes;
    },
    async listFiles(dir) {
      const inside = Object.keys(files).filter((path) => path.startsWith(`${dir}/`));
      if (inside.length === 0) throw notFound();
      return inside.map((path) => path.slice(dir.length + 1));
    },
    async writeFile(dir, file, text) {
      if (file === "index.html") pages[dir] = text;
      else written[`${dir}/${file}`] = text;
      return `/abs/${dir}/${file}`;
    },
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  };
  return { host, out, err, pages, written };
}

async function cli(argv: string[], files: Record<string, string | Uint8Array> = { "r.json": REPORT }) {
  const mem = memoryHost(files);
  const code = await run(argv, mem.host, TEMPLATE);
  return { code, ...mem };
}

describe("run", () => {
  it("writes the page and says where", async () => {
    const { code, out, err, pages } = await cli(["r.json", "-o", "site", "--title", "My <report>"]);
    expect(code).toBe(0);
    expect(err).toEqual([]);
    expect(out).toEqual(["Wrote /abs/site/index.html (1 repositories)"]);
    expect(pages.site).toContain("<title>My &lt;report&gt;</title>");
    expect(pages.site).toContain('"name":"group/app"');
  });

  it("writes to the current directory by default", async () => {
    const { pages, written } = await cli(["r.json"]);
    expect(Object.keys(pages)).toEqual(["."]);
    expect(written).toEqual({});
  });

  it("writes badges with --badges and says where", async () => {
    const { code, out, written } = await cli(["r.json", "-o", "site", "--badges"]);
    expect(code).toBe(0);
    expect(Object.keys(written)).toEqual([
      "site/badges/problems.svg",
      "site/badges/group/app/updates.svg",
      "site/badges/group/app/problems.svg",
    ]);
    expect(written["site/badges/group/app/updates.svg"]).toContain("up to date");
    expect(out).toEqual(["Wrote /abs/site/index.html (1 repositories)", "Wrote 3 badges to /abs/site/badges"]);
  });

  it("warns about repository names that can't be paths and badges the rest", async () => {
    const report = JSON.stringify({ repositories: { "../evil": { packageFiles: {} }, ok: { packageFiles: {} } } });
    const { code, err, written } = await cli(["r.json", "--badges"], { "r.json": report });
    expect(code).toBe(0);
    expect(err).toEqual([`renovate-report-html: No badges for "../evil": the name can't be used as a path.`]);
    expect(Object.keys(written)).toEqual([
      "./badges/problems.svg",
      "./badges/ok/updates.svg",
      "./badges/ok/problems.svg",
    ]);
  });

  it("prints the usage for --help", async () => {
    const { code, out } = await cli(["--help"]);
    expect(code).toBe(0);
    expect(out).toEqual([USAGE]);
  });

  it.each([[[]], [["a.json", "b.json"]]])("exits 2 with the usage for positionals %j", async (argv) => {
    const { code, err } = await cli(argv);
    expect(code).toBe(2);
    expect(err).toEqual([USAGE]);
  });

  it("exits 2 with the problem and the usage for an unknown option", async () => {
    const { code, err } = await cli(["r.json", "--nope"]);
    expect(code).toBe(2);
    expect(err).toEqual([`renovate-report-html: unknown option --nope\n\n${USAGE}`]);
  });

  it("exits 2 for an endpoint that is not http(s)", async () => {
    const { code, err } = await cli(["r.json", "--endpoint", "ftp://x"]);
    expect(code).toBe(2);
    expect(err).toEqual(["renovate-report-html: --endpoint is not a valid http(s) URL: ftp://x"]);
  });

  it.each([
    [["missing.json"], {}, "renovate-report-html: cannot read missing.json: no such file or directory"],
    [["r.json"], { "r.json": "{" }, /^renovate-report-html: r\.json is not valid JSON: /],
    [["r.json"], { "r.json": "[]" }, /^renovate-report-html: This does not look like a Renovate report/],
    [["r.json", "--icons", "none"], undefined, "renovate-report-html: cannot read none: no such file or directory"],
  ])("exits 1 with a plain message for %j", async (argv, files, message) => {
    const { code, err, pages } = await cli(argv, files);
    expect(code).toBe(1);
    expect(err).toEqual([expect.stringMatching(message)]);
    expect(pages).toEqual({});
  });

  it("embeds icons and reports what it skipped", async () => {
    const { code, out, err, pages } = await cli(["r.json", "--icons", "icons"], {
      "r.json": REPORT,
      "icons/group/app.png": PNG,
      "icons/group.txt": new TextEncoder().encode("text"),
    });
    expect(code).toBe(0);
    expect(err).toEqual([expect.stringMatching(/^renovate-report-html: group\.txt is not a PNG/)]);
    expect(out[0]).toBe("Embedded 1 project icon and 0 group icons");
    expect(pages["."]).toContain("data:image/png;base64,");
  });
});
