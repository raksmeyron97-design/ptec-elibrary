"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/admin/kit";
import { listStorageTrashAction, permanentlyDeleteStorageFileAction, restoreStorageFileAction } from "@/app/actions/storage";
import type { StorageFile } from "@/lib/types/storage";

const PAGE_SIZE = 40;

export function useStorageTrash(active: boolean, onChanged: () => void) {
  const t = useTranslations("adminStorage");
  const toast = useToast();
  const [items, setItems] = useState<StorageFile[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<StorageFile | null>(null);
  const [purging, setPurging] = useState(false);

  const load = useCallback(async (cursor = 0) => {
    const more = cursor > 0;
    if (more) setLoadingMore(true);
    else setLoading(true);
    const res = await listStorageTrashAction({ cursor, limit: PAGE_SIZE });
    setLoading(false);
    setLoadingMore(false);
    setFailed(!res.ok);
    if (!res.ok) return;
    setItems((prev) => (more ? [...prev, ...res.data.items] : res.data.items));
    setNext(res.data.pagination.nextCursor);
  }, []);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  const drop = (id: string) => {
    setItems((prev) => prev.filter((f) => f.id !== id));
    onChanged();
  };

  return {
    items,
    hasMore: next !== null,
    loading,
    failed,
    loadingMore,
    busyIds,
    target,
    purging,
    load,
    loadMore: () => load(next ?? 0),
    ask: setTarget,
    async restore(id: string) {
      setBusyIds((prev) => new Set(prev).add(id));
      const res = await restoreStorageFileAction(id);
      setBusyIds((prev) => new Set([...prev].filter((v) => v !== id)));
      if (!res.ok) return void toast.error(t("trashView.restoreFailed"));
      toast.success(t("trashView.restoredSuccess"));
      drop(id);
    },
    async purge() {
      if (!target?.id) return;
      setPurging(true);
      const res = await permanentlyDeleteStorageFileAction(target.id);
      setPurging(false);
      setTarget(null);
      if (!res.ok) return void toast.error(res.error.message);
      toast.success(t("toasts.purged", { name: target.originalName }));
      drop(target.id);
    },
  };
}
