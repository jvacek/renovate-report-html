/**
 * The whole CLI except file access, shared by the Node CLI (src/cli.ts) and the standalone
 * binary (src/binary.ts, run by rust/). Each supplies a Host, so both behave the same.
 */
import { badgeFiles } from "../report/badges.ts";
import { toReportData } from "../report/data.ts";
import { embedIcons } from "../report/icons.ts";
import { platformWebUrl } from "../report/platform.ts";
import { renderHtml } from "../report/render.ts";
import { parseReport, ReportFormatError } from "../report/schema.ts";
import { parseArgs, UsageError } from "./args.ts";

export const USAGE = `Usage: renovate-report-html <report.json> [-o <dir>] [--title <title>] [--endpoint <url>] [--icons <dir>] [--badges]

Turn a Renovate JSON report (reportType=file) into a self-contained HTML page.

Options:
  -o, --output <dir>   Output directory (default: current directory). Writes index.html.
  -t, --title <title>  Page title (default: "Renovate report").
  --endpoint <url>     Self-hosted GitHub or GitLab, as passed to Renovate's --endpoint
                       or as the web URL. Used for repository and pull request links.
  --icons <dir>        Embed repository and group icons from <dir>/<path>.<ext>, such as
                       icons/group/app.webp or icons/group.webp. Without it, GitLab icons
                       load from GitLab, which only works for public projects and groups.
  --badges             Also write SVG status badges for each repository, to
                       badges/<repository>/updates.svg and badges/<repository>/problems.svg,
                       and badges/problems.svg for the whole run.
  -h, --help           Show this help.`;

/**
 * File access and output. A failed call throws an Error with a `code` such as "ENOENT", as
 * Node's fs does, so messages read the same whichever host runs the CLI.
 */
export interface Host {
  readText(path: string): Promise<string>;
  /** Read `file`, a path relative to `dir` with `/` separators, as listed by `listFiles`. */
  readBytes(dir: string, file: string): Promise<Uint8Array>;
  /** Every regular file under `dir`, recursively, relative to it with `/` separators. Doesn't follow symlinks. */
  listFiles(dir: string): Promise<string[]>;
  /**
   * Write `text` to `file`, a path relative to `dir` with `/` separators, creating folders as
   * needed. Returns the file's absolute path.
   */
  writeFile(dir: string, file: string, text: string): Promise<string>;
  out(line: string): void;
  err(line: string): void;
}

const PROGRAM = "renovate-report-html";

/** An error to print as is, without a stack or error name. */
class CliError extends Error {}

const REASONS: Record<string, string> = {
  ENOENT: "no such file or directory",
  EACCES: "permission denied",
  EISDIR: "is a directory",
  ENOTDIR: "not a directory",
};

async function io<T>(action: string, path: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };
    throw new CliError(`cannot ${action} ${path}: ${(code && REASONS[code]) ?? message ?? String(error)}`);
  }
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

async function main(argv: string[], host: Host, template: string): Promise<number> {
  const { values, positionals } = parseArgs(argv, {
    output: { type: "string", short: "o" },
    title: { type: "string", short: "t" },
    endpoint: { type: "string" },
    icons: { type: "string" },
    badges: { type: "boolean" },
    help: { type: "boolean", short: "h" },
  });
  if (values.help) {
    host.out(USAGE);
    return 0;
  }
  const [input] = positionals;
  if (!input || positionals.length > 1) {
    host.err(USAGE);
    return 2;
  }
  if (values.endpoint) {
    try {
      platformWebUrl(values.endpoint);
    } catch {
      host.err(`${PROGRAM}: --endpoint is not a valid http(s) URL: ${values.endpoint}`);
      return 2;
    }
  }

  const text = await io("read", input, () => host.readText(input));
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new CliError(`${input} is not valid JSON: ${(error as Error).message}`);
  }
  let data = toReportData(parseReport(json), { title: values.title, platformUrl: values.endpoint });

  const iconDir = values.icons;
  if (iconDir) {
    const files = await io("read", iconDir, () => host.listFiles(iconDir));
    const result = await embedIcons(data, files, (file) => io("read", file, () => host.readBytes(iconDir, file)));
    data = result.data;
    for (const warning of result.warnings) host.err(`${PROGRAM}: ${warning}`);
    host.out(`Embedded ${count(result.embedded, "project icon")} and ${count(result.embeddedGroups, "group icon")}`);
  }

  const outDir = values.output ?? ".";
  const html = renderHtml(template, data);
  const file = await io("write", outDir, () => host.writeFile(outDir, "index.html", html));
  host.out(`Wrote ${file} (${data.repositories.length} repositories)`);

  if (values.badges) {
    const { files, warnings } = badgeFiles(data);
    for (const badge of files) {
      await io("write", `${outDir}/${badge.path}`, () => host.writeFile(outDir, badge.path, badge.svg));
    }
    for (const warning of warnings) host.err(`${PROGRAM}: ${warning}`);
    // The host's absolute path, so the message reads the same on every platform.
    host.out(`Wrote ${count(files.length, "badge")} to ${file.slice(0, -"index.html".length)}badges`);
  }
  return 0;
}

/** Run the CLI and return its exit code: 0 on success, 2 for a wrong command line, 1 for anything else. */
export async function run(argv: string[], host: Host, template: string): Promise<number> {
  try {
    return await main(argv, host, template);
  } catch (error) {
    if (error instanceof UsageError) {
      host.err(`${PROGRAM}: ${error.message}\n\n${USAGE}`);
      return 2;
    }
    const known = error instanceof CliError || error instanceof ReportFormatError;
    host.err(`${PROGRAM}: ${known ? error.message : String(error)}`);
    return 1;
  }
}
