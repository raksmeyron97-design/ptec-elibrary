import type { StorageCategorySummary, StorageFile, StorageFolderEntry } from "@/lib/types/storage";
import type { SortBy, SortOrder } from "./StorageToolbar";

export type Space = { files: number; bytes: number };

/**
 * One row per shelf, the biggest first.
 *
 * The storage service reports one row per folder, and every book has a folder
 * of its own (`books/health/book-3f87kojq`), so the raw list is over a thousand
 * rows. The last segment is the record, the path before it is the shelf.
 */
export function spaceByShelf(categories: StorageCategorySummary[]): (Space & { folder: string })[] {
  const shelves = new Map<string, Space>();
  for (const c of categories) {
    const parts = c.folder.split("/").filter(Boolean);
    const shelf = parts.length > 1 ? parts.slice(0, -1).join("/") : (parts[0] ?? c.folder);
    const sum = shelves.get(shelf) ?? { files: 0, bytes: 0 };
    shelves.set(shelf, { files: sum.files + c.files, bytes: sum.bytes + c.bytes });
  }
  return [...shelves].map(([folder, sum]) => ({ folder, ...sum })).sort((a, b) => b.bytes - a.bytes);
}

/** The folders at the top, by name, as the summary knows them. */
export function topFolders(categories: StorageCategorySummary[]): StorageFolderEntry[] {
  const names = new Set(categories.map((c) => c.folder.split("/").filter(Boolean)[0]).filter(Boolean));
  return [...names].sort().map((name) => ({ type: "folder", name, path: name }));
}

/** Everything under a folder, itself included. */
export function spaceUnder(folder: string, categories: StorageCategorySummary[]): Space {
  const sum = { files: 0, bytes: 0 };
  for (const c of categories) {
    if (c.folder !== folder && !c.folder.startsWith(`${folder}/`)) continue;
    sum.files += c.files;
    sum.bytes += c.bytes;
  }
  return sum;
}

type Labels = { (key: never): string; has: (key: never) => boolean };

/** "books/health" → "Books / health". Only the first segment has a name. */
export function folderLabel(folder: string, t: Labels): string {
  const [top, ...rest] = folder.split("/");
  return [t.has(top as never) ? t(top as never) : top, ...rest].join(" / ");
}

export function sortFiles<T extends StorageFile>(files: T[], sortBy: SortBy, order: SortOrder): T[] {
  const sign = order === "asc" ? 1 : -1;
  return [...files].sort((a, b) => {
    if (sortBy === "size") return sign * (a.size - b.size);
    if (sortBy === "modified") return sign * a.updatedAt.localeCompare(b.updatedAt);
    return sign * a.originalName.localeCompare(b.originalName);
  });
}
