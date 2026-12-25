"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  listStorageFilesAction,
  resolveStorageUploadersAction,
  searchStorageFilesAction,
} from "@/app/actions/storage";
import { sortFiles } from "@/components/admin/storage/folders";
import type { StorageFilters } from "@/components/admin/storage/StorageToolbar";
import type { StorageActionError, StorageFile, StorageFolderEntry, StorageListItem, StoragePagination } from "@/lib/types/storage";

export type LoadError = "forbidden" | "unauthorized" | "unavailable" | "error";

const PAGE_SIZE = 40;
/** The library has nine top folders; this is only a ceiling. */
const ROOT_FOLDERS = 100;

function errorOf({ code }: StorageActionError): LoadError {
  if (code === "FORBIDDEN") return "forbidden";
  if (code === "UNAUTHORIZED") return "unauthorized";
  return ["STORAGE_UNAVAILABLE", "NETWORK_ERROR", "TIMEOUT"].includes(code) ? "unavailable" : "error";
}

/**
 * The files on screen, and the folder they come from.
 *
 * Inside a folder they are the folder's own page. At the top, or with a search
 * word, they come from every folder, and there the service applies the type and
 * the uploader itself but has no order; inside a folder it orders them but has
 * no filters. What the service cannot do is done here on the loaded rows, and
 * `partial` says so while there are more to load.
 */
export function useStorageFiles(active: boolean) {
  const [folder, setFolder] = useState("");
  const [filters, setFilters] = useState<StorageFilters>({ q: "", extension: "", uploadedBy: "", sortBy: "modified", order: "desc" });
  const [folders, setFolders] = useState<StorageFolderEntry[]>([]);
  const [loaded, setLoaded] = useState<StorageFile[]>([]);
  const [pagination, setPagination] = useState<StoragePagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<LoadError | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const requestGen = useRef(0);

  const everywhere = !folder || filters.q.trim() !== "";

  const load = useCallback(
    async (targetFolder: string, f: StorageFilters, opts: { silent?: boolean; cursor?: number } = {}) => {
      const gen = ++requestGen.current;
      const append = opts.cursor !== undefined;
      if (append) setLoadingMore(true);
      else if (opts.silent) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);

      const q = f.q.trim();
      const wide = !targetFolder || q !== "";
      const page = { cursor: opts.cursor ?? 0, limit: PAGE_SIZE };
      const [result, root] = await Promise.all([
        wide
          ? searchStorageFilesAction({
              q: q || undefined,
              extension: f.extension || undefined,
              uploadedBy: f.uploadedBy || undefined,
              status: "active",
              ...page,
            })
          : listStorageFilesAction(targetFolder, { sortBy: f.sortBy, order: f.order, ...page }),
        !targetFolder && !append ? listStorageFilesAction("", { sortBy: "name", order: "asc", limit: ROOT_FOLDERS }) : null,
      ]);

      if (gen !== requestGen.current) return; // a newer request superseded this one
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);

      const failed = !result.ok ? result.error : root && !root.ok ? root.error : null;
      if (failed || !result.ok) {
        setLoadError(errorOf(failed!));
        return;
      }

      const items = result.data.items as (StorageListItem | StorageFile)[];
      const isFolder = (i: StorageListItem | StorageFile): i is StorageFolderEntry => "type" in i && i.type === "folder";
      const files = items.filter((i): i is StorageFile => !isFolder(i));
      const subfolders = root?.ok ? root.data.items.filter(isFolder) : items.filter(isFolder);
      const merge = <T,>(old: T[], next: T[], key: (v: T) => string) => {
        // A page can overlap the one before it after an upload.
        const seen = new Set(old.map(key));
        return [...old, ...next.filter((v) => !seen.has(key(v)))];
      };
      setLoaded((prev) => (append ? merge(prev, files, (v) => v.storageKey) : files));
      setFolders((prev) => (append ? merge(prev, subfolders, (v) => v.path) : subfolders));
      setPagination(result.data.pagination);
    },
    [],
  );

  // Only the search word waits for the typing to stop.
  useEffect(() => {
    if (!active) return;
    const handle = setTimeout(() => load(folder, filters), filters.q ? 300 : 0);
    return () => clearTimeout(handle);
  }, [folder, filters, active, load]);

  /* Uploader ids → names, asked once per id and kept across pages. An id that
     resolves to nothing is kept as "", so a deleted account is asked about
     once. */
  const [uploaderNames, setUploaderNames] = useState<Record<string, string>>({});
  useEffect(() => {
    const ids = [...new Set(loaded.map((f) => f.uploadedBy).filter((id): id is string => !!id && !(id in uploaderNames)))];
    if (ids.length === 0) return;
    let alive = true;
    resolveStorageUploadersAction(ids).then((res) => {
      if (!alive || !res.ok) return;
      setUploaderNames((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, res.data[id] ?? ""])) }));
    });
    return () => {
      alive = false;
    };
  }, [loaded, uploaderNames]);

  const files = useMemo(() => {
    if (everywhere) return sortFiles(loaded, filters.sortBy, filters.order);
    return loaded.filter(
      (f) => (!filters.extension || f.extension === filters.extension) && (!filters.uploadedBy || f.uploadedBy === filters.uploadedBy),
    );
  }, [loaded, everywhere, filters]);

  const selectable = useMemo(() => files.filter((f) => f.id), [files]);
  const selectedFiles = useMemo(() => selectable.filter((f) => selected.has(f.storageKey)), [selectable, selected]);

  const toggleSelect = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const toggleSelectAll = () =>
    setSelected((prev) => {
      const keys = selectable.map((f) => f.storageKey);
      if (!keys.every((k) => prev.has(k))) return new Set([...prev, ...keys]);
      return new Set([...prev].filter((k) => !keys.includes(k)));
    });
  const unselect = (keys: string[]) => setSelected((prev) => new Set([...prev].filter((k) => !keys.includes(k))));

  return {
    folder,
    openFolder: (path: string) => {
      setFolder(path);
      setFilters((prev) => ({ ...prev, q: "" }));
      setSelected(new Set());
    },
    filters,
    changeFilters: (next: Partial<StorageFilters>) => {
      setFilters((prev) => ({ ...prev, ...next }));
      // The ticked rows may be gone.
      setSelected(new Set());
    },
    everywhere,
    filtered: Boolean(filters.q.trim() || filters.extension || filters.uploadedBy),
    partial: pagination?.nextCursor != null && (everywhere || Boolean(filters.extension || filters.uploadedBy)),
    folders,
    files,
    loadedCount: loaded.length + (everywhere ? 0 : folders.length),
    pagination,
    loading,
    refreshing,
    loadingMore,
    loadError,
    refresh: () => load(folder, filters, { silent: true }),
    retry: () => load(folder, filters),
    loadMore: () => load(folder, filters, { cursor: pagination?.nextCursor ?? 0 }),
    uploaderNames,
    selected,
    selectedFiles,
    toggleSelect,
    toggleSelectAll,
    unselect,
  };
}
