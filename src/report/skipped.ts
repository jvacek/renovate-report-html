/** Skip reasons: what kind each is and what it means. */

/** Reasons that only mean the config asked for the skip, so they are hidden unless asked for. */
export const CONFIGURED_SKIP_REASONS = ["disabled", "ignored", "package-rules"];

/**
 * What a skip says about the dependency: `fix` usually means something in the file can be
 * changed so Renovate can update it, `config` that the config asked for it, `security` a
 * malicious version, and `unsupported` that Renovate cannot handle this kind of reference.
 */
export type SkipKind = "fix" | "config" | "security" | "unsupported";

const FIX_REASONS = [
  "contains-variable",
  "unspecified-version",
  "not-a-version",
  "version-placeholder",
  "name-placeholder",
  "missing-depname",
  "unversioned-reference",
];

export function skipKind(reason: string): SkipKind {
  if (CONFIGURED_SKIP_REASONS.includes(reason)) return "config";
  if (reason.startsWith("malicious-")) return "security";
  if (reason.startsWith("invalid-") || FIX_REASONS.includes(reason)) return "fix";
  return "unsupported";
}

/** Plain explanations of the reasons people meet most. Others show without one. */
export const SKIP_REASON_MEANINGS: Record<string, string> = {
  "unspecified-version": "No version is given, so there is nothing to update from",
  "invalid-value": "The value is not a version Renovate can update, such as latest or a bare image name",
  "invalid-version": "The version does not fit this package's versioning scheme",
  "contains-variable": "Uses a variable, so the real value is only known at build time",
  "not-a-version": "The value is not a version",
  "version-placeholder": "The version is a placeholder",
  "name-placeholder": "The name is a placeholder",
  "missing-depname": "Renovate could not tell which package this is",
  "unversioned-reference": "Points at a branch or similar instead of a version",
  disabled: "Turned off in the config",
  ignored: "Listed in ignoreDeps or ignorePaths",
  "package-rules": "Turned off by a package rule",
  "unsupported-datasource": "Renovate has no way to look this package up",
  "unsupported-version": "Renovate cannot read this kind of version",
  unsupported: "Renovate does not support this kind of reference",
  "unknown-registry": "Comes from a registry Renovate does not know",
  "local-dependency": "A local path, not a published package",
  "path-dependency": "A local path, not a published package",
  "file-dependency": "A local file, not a published package",
  "git-dependency": "Comes straight from a git repository",
  "internal-package": "Part of this repository",
  "lockfile-only": "Only in the lock file, not declared in a package file",
  "malicious-version-in-use": "The version in use is known to be malicious",
  "malicious-update-proposed": "A newer version is known to be malicious, so Renovate stays on this one",
};
