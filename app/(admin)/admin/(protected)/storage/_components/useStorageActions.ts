"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/admin/kit";
import {
  copyStorageFileAction,
  createStorageFolderAction,
  getStorageSignedUrlAction,
  moveStorageFileAction,
  renameStorageFileAction,
  trashStorageFileAction,
} from "@/app/actions/storage";
import { adminStorageDownloadHref } from "@/lib/admin/storage-shared";
import type { StorageItemIntent } from "@/components/admin/storage/StorageItemMenu";
import type { StorageFile } from "@/lib/types/storage";

type Dialog = "upload" | "folder" | "rename" | "move" | "trash" | "bulkTrash" | "details";

/** What a file's buttons do, and the dialog that is open for it. */
export function useStorageActions({
  folder,
  onChanged,
  onRemoved,
}: {
  folder: string;
  /** The list and the totals are out of date. */
  onChanged: (totals: boolean) => void;
  onRemoved: (storageKeys: string[]) => void;
}) {
  const t = useTranslations("adminStorage");
  const toast = useToast();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  /** Stays after a dialog closes, so it does not empty while it fades. */
  const [file, setFile] = useState<StorageFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyKeys, setBusyKeys] = useState<Set<string>>(new Set());

  function show(next: Dialog, target: StorageFile | null = file) {
    setError(null);
    setFile(target);
    setDialog(next);
  }

  async function withBusy(key: string, fn: () => Promise<void>) {
    setBusyKeys((prev) => new Set(prev).add(key));
    await fn().finally(() => setBusyKeys((prev) => new Set([...prev].filter((k) => k !== key))));
  }

  /** Runs a dialog's action: closes it when it worked, says why when not. */
  async function submit<T>(run: () => Promise<{ ok: true; data: T } | { ok: false; error: { message: string } }>, done: string, totals: boolean) {
    setBusy(true);
    const res = await run();
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return false;
    }
    setDialog(null);
    toast.success(done);
    onChanged(totals);
    return true;
  }

  function copyLink(target: StorageFile) {
    void withBusy(target.storageKey, async () => {
      const res = await getStorageSignedUrlAction(target.storageKey);
      if (!res.ok) return void toast.error(res.error.message);
      try {
        await navigator.clipboard.writeText(res.data.url);
        toast.success(t("actions.linkCopied"));
      } catch {
        // Say so rather than report a copy that did not happen.
        toast.error(t("actions.linkCopyFailed"));
      }
    });
  }

  function duplicate(target: StorageFile) {
    void withBusy(target.storageKey, async () => {
      const res = await copyStorageFileAction(target.storageKey, target.folder.split("/")[0] ?? target.folder);
      if (!res.ok) return void toast.error(res.error.message);
      toast.success(t("toasts.copied", { name: target.originalName }));
      onChanged(true);
    });
  }

  function handle(target: StorageFile, intent: StorageItemIntent) {
    if (intent === "preview") return show("details", target);
    if (intent === "download") return void (window.location.href = adminStorageDownloadHref(target.storageKey, "download"));
    if (intent === "copyLink") return copyLink(target);
    if (intent === "copy") {
      setDialog(null);
      return duplicate(target);
    }
    // Replacing is uploading the new version into the same folder.
    if (intent === "replace") return show("upload", target);
    show(intent, target);
  }

  return {
    dialog,
    file,
    busy,
    error,
    busyKeys,
    show,
    close: () => setDialog(null),
    handle,
    createFolder: (name: string) => submit(() => createStorageFolderAction(folder, name), t("toasts.folderCreated", { name }), false),
    rename: (name: string) => submit(() => renameStorageFileAction(file!.storageKey, name), t("toasts.renamed", { name }), false),
    move: (to: string) =>
      submit(
        () => moveStorageFileAction(file!.storageKey, to),
        t("toasts.moved", { name: file!.originalName, folder: t.has(`categories.${to}` as never) ? t(`categories.${to}` as never) : to }),
        true,
      ),
    async trash() {
      const target = file!;
      setBusy(true);
      const res = await trashStorageFileAction(target.storageKey);
      setBusy(false);
      setDialog(null);
      if (!res.ok) return void toast.error(res.error.message);
      toast.success(t("toasts.trashed", { name: target.originalName }));
      onRemoved([target.storageKey]);
      onChanged(true);
    },
    /** One at a time, because the service takes one key per call. What did not
     *  move is counted, never hidden behind the ones that did. */
    async trashAll(files: StorageFile[]) {
      setBusy(true);
      const removed: string[] = [];
      for (const target of files) if ((await trashStorageFileAction(target.storageKey)).ok) removed.push(target.storageKey);
      setBusy(false);
      setDialog(null);
      const failed = files.length - removed.length;
      if (failed === 0) toast.success(t("toasts.bulkTrashed", { count: removed.length }));
      else if (removed.length === 0) toast.error(t("toasts.bulkTrashFailed", { count: failed }));
      else toast.warning(t("toasts.bulkTrashPartial", { done: removed.length, failed }));
      onRemoved(removed);
      onChanged(true);
    },
  };
}
