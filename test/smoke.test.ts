/**
 * Builds the real viewer and CLI, renders the fixture, and runs the page in
 * happy-dom to check it boots and shows the data.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Browser } from "happy-dom";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };

const root = new URL("..", import.meta.url).pathname;
const outDir = mkdtempSync(join(tmpdir(), "renovate-report-html-"));
let html = "";

beforeAll(() => {
  const bin = (name: string) => join(root, "node_modules", ".bin", name);
  // Vitest sets NODE_ENV=test; build the way `pnpm build` does.
  const env = { ...process.env, NODE_ENV: "production" };
  execFileSync(bin("vite"), ["build", "--logLevel", "error"], { cwd: root, env });
  execFileSync(bin("tsdown"), ["--logLevel", "error"], { cwd: root, env });
  execFileSync(
    process.execPath,
    ["dist/cli.mjs", "fixtures/github-report.json", "-o", outDir, "--title", "Smoke <test>"],
    { cwd: root },
  );
  html = readFileSync(join(outDir, "index.html"), "utf8");
}, 60_000);

afterAll(() => rmSync(outDir, { recursive: true, force: true }));

/** Load the page in happy-dom (our own build, so evaluating its script is fine). */
async function boot(hash: string) {
  const browser = new Browser({
    settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true },
  });
  const page = browser.newPage();
  page.url = `http://localhost/index.html${hash}`;
  page.content = html;
  await page.waitUntilComplete();
  return {
    document: page.mainFrame.document,
    window: page.mainFrame.window,
    console: page.virtualConsolePrinter,
    waitUntilComplete: () => page.waitUntilComplete(),
    close: () => browser.close(),
  };
}

describe("rendered page", () => {
  it("is a single self-contained file with the data embedded", () => {
    expect(html).toContain("<title>Smoke &lt;test&gt;</title>");
    expect(html).toContain('"name":"expressjs/express"');
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/<link[^>]+stylesheet/);
    expect(html).not.toContain("loadDevFixture");
  });

  it("boots and renders the overview", async () => {
    const page = await boot("#/");
    expect(page.console.readAsString()).toBe("");
    expect(page.document.querySelector("h1")?.textContent).toBe("Overview");
    expect(page.document.body.textContent).toContain("527");
    const footer = page.document.querySelector("footer");
    expect(footer?.textContent).toContain(`v${pkg.version}`);
    expect(footer?.querySelector("a")?.getAttribute("href")).toBe("https://github.com/jvacek/renovate-report-html");
    await page.close();
  });

  it("lists every repository on the repositories page", async () => {
    const page = await boot("#/repos");
    expect(page.document.querySelectorAll(`tbody a[href^="#/repo/"]`)).toHaveLength(5);
    await page.close();
  });

  it("lists skipped dependencies for a manager and reason", async () => {
    const page = await boot("#/skipped?manager=dockerfile&reason=invalid-value");
    expect(page.console.readAsString()).toBe("");
    const rows = page.document.querySelectorAll(".skip-matrix ~ .table-wrap tbody tr");
    expect(rows).toHaveLength(4);
    expect(page.document.querySelector(".skip-matrix td.selected")?.textContent).toBe("4");
    await page.close();
  });

  it("clears every filter at once", async () => {
    const page = await boot("#/skipped?manager=dockerfile&reason=invalid-value&all=1");
    const clear = () => [...page.document.querySelectorAll("button")].find((b) => b.textContent === "Clear filters");
    clear()?.click();
    await page.waitUntilComplete();
    expect(page.window.location.hash).toBe("#/skipped");
    expect(clear()).toBeUndefined();
    await page.close();
  });

  it("clears the package filters", async () => {
    const page = await boot("#/packages?q=action&ds=npm");
    const clear = () => [...page.document.querySelectorAll("button")].find((b) => b.textContent === "Clear filters");
    clear()?.click();
    await page.waitUntilComplete();
    expect(page.window.location.hash).toBe("#/packages");
    expect(clear()).toBeUndefined();
    await page.close();
  });

  it("searches the options of a long filter menu", async () => {
    const page = await boot("#/packages");
    const menu = page.document.querySelector(".menu-picker-menu");
    const options = () => menu?.querySelectorAll("label").length ?? 0;
    const all = options();
    expect(all).toBeGreaterThan(8);
    const search = menu?.querySelector("input");
    if (search?.type !== "search") throw new Error("no search box");
    search.value = "npm";
    search.dispatchEvent(new page.window.Event("input", { bubbles: true }));
    await page.waitUntilComplete();
    expect(options()).toBeGreaterThan(0);
    expect(options()).toBeLessThan(all);
    await page.close();
  });

  it("nests repositories in folders that collapse by default", async () => {
    const page = await boot("#/repos");
    const buttons = () => [...page.document.querySelectorAll("button")];
    expect(
      buttons()
        .find((b) => b.textContent === "Folders")
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
    const toggles = buttons().filter((b) => b.classList.contains("tree-toggle"));
    expect(toggles.length).toBeGreaterThan(0);
    const rows = page.document.querySelectorAll("tbody tr").length;
    expect(rows).toBe(5 + toggles.length);
    toggles[0]?.click();
    await page.waitUntilComplete();
    expect(page.document.querySelectorAll("tbody tr").length).toBeLessThan(rows);
    await page.close();
  });

  it("shows full paths when chosen", async () => {
    const page = await boot("#/repos");
    [...page.document.querySelectorAll("button")].find((b) => b.textContent === "Full paths")?.click();
    await page.waitUntilComplete();
    expect(page.document.querySelectorAll("tbody tr")).toHaveLength(5);
    expect(page.document.querySelector("tbody")?.textContent).toContain("pallets/flask");
    await page.close();
  });

  // The CLI keeps Renovate's order and the viewer sorts on load. The problems page lists
  // repositories as it gets them (the repositories table sorts itself), so it shows the difference.
  it("lists repositories in name order", async () => {
    const page = await boot("#/problems");
    expect([...page.document.querySelectorAll("h2 a")].map((a) => a.textContent)).toEqual([
      "docker-library/hello-world",
      "expressjs/express",
      "oapi-codegen/oapi-codegen",
      "renovatebot/github-action",
    ]);
    await page.close();
  });

  it("renders a repository from a deep link", async () => {
    const page = await boot(`#/repo/${encodeURIComponent("pallets/flask")}`);
    expect(page.document.querySelector("h1")?.textContent).toBe("pallets/flask");
    await page.close();
  });

  it.each([
    ["#/packages", "express"],
    ["#/repos", "flask"],
    ["#/skipped", "express"],
    [`#/repo/${encodeURIComponent("pallets/flask")}`, "pytest"],
  ])("filters %s as you type and puts the search in the link once typing pauses", async (hash, query) => {
    const page = await boot(hash);
    const rows = page.document.querySelectorAll("tbody tr").length;
    const input = page.document.querySelector('input[type="search"]');
    if (!(input instanceof page.window.HTMLInputElement)) throw new Error("no search box");
    input.value = query;
    input.dispatchEvent(new page.window.Event("input", { bubbles: true }));
    await Promise.resolve();
    expect(page.window.location.hash).toBe(hash);
    await page.waitUntilComplete();
    expect(page.window.location.hash).toBe(`${hash}?q=${query}`);
    const filtered = page.document.querySelectorAll("tbody tr").length;
    expect(filtered).toBeGreaterThan(0);
    expect(filtered).toBeLessThan(rows);
    await page.close();
  });

  it("applies a repository filter from the link", async () => {
    const page = await boot(`#/repo/${encodeURIComponent("pallets/flask")}?updates=1`);
    const count = page.document.querySelector(".toolbar .muted")?.textContent ?? "";
    const [shown, total] = count.split(" of ").map(Number);
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(total ?? 0);
    await page.close();
  });

  it("leaves the open PRs page out of the nav when there are none", async () => {
    const page = await boot("#/changes");
    expect(page.document.querySelector("h1")?.textContent).toBe("Open pull requests");
    expect(page.document.body.textContent).toContain("No open Renovate pull requests");
    expect(page.document.querySelector('nav a[href="#/changes"]')).toBeNull();
    await page.close();
  });
});
