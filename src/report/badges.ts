/**
 * Status badges per repository, as SVG files in the shields.io "flat" style, so READMEs and
 * GitLab group badges can show them. Drawn here rather than by shields.io, which can't reach
 * reports on private hosts.
 */
import type { Problem, ReportData, Repository } from "./data.ts";
import { allDeps, updateTypeOf } from "./stats.ts";

export interface Badge {
  label: string;
  message: string;
  color: string;
}

/** shields.io's named colours. */
const COLORS = {
  red: "#e05d44",
  orange: "#fe7d37",
  yellow: "#dfb317",
  blue: "#007ec6",
  green: "#4c1",
};

const LABEL = "renovate";

/** Pending updates, coloured by the riskiest one. Counted as on the Repositories page. */
export function updatesBadge(repo: Repository): Badge {
  const types = new Set<string>();
  let count = 0;
  for (const { dep } of allDeps([repo])) {
    for (const update of dep.updates) {
      count++;
      types.add(updateTypeOf(update));
    }
  }
  if (count === 0) return { label: LABEL, message: "up to date", color: COLORS.green };
  const color = types.has("major") ? COLORS.red : types.has("minor") ? COLORS.yellow : COLORS.blue;
  return { label: LABEL, message: plural(count, "update"), color };
}

/** Problems Renovate logged: red with an error, orange with only warnings. */
export function problemsBadge(problems: Problem[]): Badge {
  const count = problems.length;
  if (count === 0) return { label: LABEL, message: "no problems", color: COLORS.green };
  const error = problems.some((p) => (p.level ?? 0) >= 50);
  return { label: LABEL, message: plural(count, "problem"), color: error ? COLORS.red : COLORS.orange };
}

/** Every problem in the run: the run's own and each repository's. */
export const allProblems = (data: ReportData): Problem[] => [
  ...data.problems,
  ...data.repositories.flatMap((r) => r.problems),
];

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/**
 * Verdana 11px advance widths for ASCII 32 to 126, from shields.io's table (anafanafo, MIT).
 * Badge text has to be measured without a font engine, in Node and in the standalone binary.
 */
const WIDTHS = [
  3.87, 4.33, 5.05, 9, 6.99, 11.84, 7.99, 2.95, 5, 5, 6.99, 9, 4, 5, 4, 5, 6.99, 6.99, 6.99, 6.99, 6.99, 6.99, 6.99,
  6.99, 6.99, 6.99, 5, 5, 9, 9, 9, 6, 11, 7.52, 7.54, 7.68, 8.48, 6.96, 6.32, 8.53, 8.27, 4.63, 5, 7.62, 6.12, 9.27,
  8.23, 8.66, 6.63, 8.66, 7.65, 7.52, 6.78, 8.05, 7.52, 10.88, 7.54, 6.77, 7.54, 5, 5, 5, 9, 6.99, 6.99, 6.61, 6.85,
  5.73, 6.85, 6.55, 3.87, 6.85, 6.96, 3.02, 3.79, 6.51, 3.02, 10.7, 6.96, 6.68, 6.85, 6.85, 4.69, 5.73, 4.33, 6.96,
  6.51, 9, 6.51, 6.51, 5.78, 6.98, 5, 6.98, 9,
];
/** For anything outside the table: the width of "m", so text gets room rather than overflowing. */
const WIDEST = 10.7;

/** Rounded as shields.io does: down, then up to odd, which keeps text on the pixel grid. */
export function textWidth(text: string): number {
  let width = 0;
  for (const char of text) width += WIDTHS[(char.codePointAt(0) ?? 0) - 32] ?? WIDEST;
  const whole = Math.floor(width);
  return whole % 2 === 0 ? whole + 1 : whole;
}

const escapeXml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

/** Same geometry as shields.io's flat badges, text drawn at 10x and scaled down for precision. */
export function renderBadge({ label, message, color }: Badge): string {
  const labelText = textWidth(label);
  const messageText = textWidth(message);
  const left = labelText + 10;
  const width = left + messageText + 10;
  const title = escapeXml(`${label}: ${message}`);
  const text = (content: string, x: number, length: number) => {
    const attrs = `x="${x * 10}" transform="scale(.1)" textLength="${length * 10}"`;
    const escaped = escapeXml(content);
    return `<text aria-hidden="true" ${attrs} y="150" fill="#010101" fill-opacity=".3">${escaped}</text><text ${attrs} y="140">${escaped}</text>`;
  };
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${title}">`,
    `<title>${title}</title>`,
    `<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>`,
    `<clipPath id="r"><rect width="${width}" height="20" rx="3" fill="#fff"/></clipPath>`,
    `<g clip-path="url(#r)"><rect width="${left}" height="20" fill="#555"/><rect x="${left}" width="${width - left}" height="20" fill="${color}"/><rect width="${width}" height="20" fill="url(#s)"/></g>`,
    `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="110">`,
    text(label, 6 + labelText / 2, labelText),
    text(message, left + 4 + messageText / 2, messageText),
    "</g></svg>",
  ].join("");
}

export interface BadgeFiles {
  /** Paths relative to the output directory, with `/`. */
  files: { path: string; svg: string }[];
  warnings: string[];
}

/** Renovate takes repository names from the platform, but a report is still just a file. */
function isSafePath(name: string): boolean {
  return name.split("/").every((part) => part !== "" && part !== "." && part !== ".." && !/[\\\0]/.test(part));
}

/**
 * `badges/<repository>/<badge>.svg`, so a GitLab group badge can point at
 * `badges/%{project_path}/updates.svg` and every project in the group gets its own.
 * `badges/problems.svg` counts the whole run, for wherever Renovate itself is looked after.
 */
export function badgeFiles(data: ReportData): BadgeFiles {
  const files: BadgeFiles["files"] = [
    { path: "badges/problems.svg", svg: renderBadge(problemsBadge(allProblems(data))) },
  ];
  const warnings: string[] = [];
  for (const repo of data.repositories) {
    // A repository named problems.svg would need a folder where the run's badge is.
    if (!isSafePath(repo.name) || repo.name === "problems.svg") {
      warnings.push(`No badges for ${JSON.stringify(repo.name)}: the name can't be used as a path.`);
      continue;
    }
    files.push(
      { path: `badges/${repo.name}/updates.svg`, svg: renderBadge(updatesBadge(repo)) },
      { path: `badges/${repo.name}/problems.svg`, svg: renderBadge(problemsBadge(repo.problems)) },
    );
  }
  return { files, warnings };
}
