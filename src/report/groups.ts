/**
 * Repository paths as a folder tree (GitLab groups and subgroups, or GitHub owners), and the
 * table rows that show it.
 */

import { splitRepoName } from "./platform.ts";

export interface Folder<T> {
  /** Full group path, such as "group/sub". Empty for the root. */
  path: string;
  /** What the row shows: the path below the parent folder, such as "sub" or "sub/deeper". */
  label: string;
  folders: Folder<T>[];
  items: T[];
}

/** "a/b/c" -> ["a", "a/b"]: every group a repository sits in, outermost first. */
export function parentPaths(name: string): string[] {
  const parts = name.split("/").slice(0, -1);
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

/** Every group path the repositories sit in, without duplicates. */
export function groupPaths(names: string[]): string[] {
  return [...new Set(names.flatMap(parentPaths))];
}

/**
 * Nest items by their repository path. A folder that holds nothing but one subfolder merges
 * into it ("a" + "a/b" becomes "a/b"), so long chains of single subgroups take one row.
 */
export function buildFolderTree<T>(items: T[], nameOf: (item: T) => string): Folder<T> {
  const root: Folder<T> = { path: "", label: "", folders: [], items: [] };
  const byPath = new Map<string, Folder<T>>([["", root]]);
  const folderAt = (path: string): Folder<T> => {
    let folder = byPath.get(path);
    if (!folder) {
      const cut = path.lastIndexOf("/");
      folder = { path, label: path.slice(cut + 1), folders: [], items: [] };
      byPath.set(path, folder);
      folderAt(cut === -1 ? "" : path.slice(0, cut)).folders.push(folder);
    }
    return folder;
  };
  for (const item of items) {
    const name = nameOf(item);
    folderAt(name.slice(0, Math.max(0, name.lastIndexOf("/")))).items.push(item);
  }
  return compact(root);
}

function compact<T>(folder: Folder<T>): Folder<T> {
  const folders = folder.folders.map((child) => {
    let merged = child;
    while (merged.items.length === 0 && merged.folders.length === 1) {
      const [only] = merged.folders as [Folder<T>];
      merged = { ...only, label: `${merged.label}/${only.label}` };
    }
    return compact(merged);
  });
  return { ...folder, folders };
}

/** How tables show repository names: the full path, the project name alone, or nested in group folders. */
export type RepoView = "paths" | "names" | "folders";

/** One item, or a group folder whose totals cover every item below it. */
export type TreeRow<T, S> = S & {
  /** The item's key, or the group path for folders. */
  key: string;
  /** What the name column shows and sorts by. */
  label: string;
  item?: T;
  folder?: {
    path: string;
    children: TreeRow<T, S>[];
    /** Any item in the group, for the platform. */
    first: T;
    count: number;
  };
};

/**
 * Table rows for items that belong to a repository, in the given view. Every row gets
 * `totalsOf` the items it covers: its own item, or everything in its folder.
 */
export function treeRows<T, S extends object>(
  items: T[],
  view: RepoView,
  { nameOf, keyOf, totalsOf }: { nameOf: (item: T) => string; keyOf: (item: T) => string; totalsOf: (items: T[]) => S },
): TreeRow<T, S>[] {
  const shortName = (item: T) => splitRepoName(nameOf(item)).name;
  const leaf = (item: T, label: string): TreeRow<T, S> => ({ ...totalsOf([item]), key: keyOf(item), label, item });
  if (view !== "folders") return items.map((item) => leaf(item, view === "names" ? shortName(item) : nameOf(item)));
  const itemsIn = (folder: Folder<T>): T[] => [...folder.items, ...folder.folders.flatMap(itemsIn)];
  const rows = (folder: Folder<T>): TreeRow<T, S>[] => [
    ...folder.folders.map((sub): TreeRow<T, S> => {
      const all = itemsIn(sub);
      return {
        ...totalsOf(all),
        key: sub.path,
        label: sub.label,
        folder: { path: sub.path, children: rows(sub), first: all[0] as T, count: all.length },
      };
    }),
    ...folder.items.map((item) => leaf(item, shortName(item))),
  ];
  return rows(buildFolderTree(items, nameOf));
}

export const treeChildren = <T, S>(row: TreeRow<T, S>) => row.folder?.children;
export const treeRowKey = <T, S>(row: TreeRow<T, S>) => row.key;

/** Whether any name has a group path to hide or nest. */
export const hasGroups = (names: string[]) => names.some((name) => name.includes("/"));
