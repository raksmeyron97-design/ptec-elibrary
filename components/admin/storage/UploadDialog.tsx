"use client";

import { useCallback, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CircleCheck, CircleX, File as FileIcon, Loader2, UploadCloud, X } from "lucide-react";
import { ButtonBusy, FormSelect } from "@/components/admin/kit/form";
import { DROPZONE_CLASS } from "@/components/admin/kit/form/styles";
import StorageDialogShell from "./StorageDialogShell";
import { STORAGE_CATEGORIES } from "@/lib/types/storage";
import { formatBytes } from "@/lib/admin/storage-shared";
import { uploadStorageFilesAction } from "@/app/actions/storage";

type QueueItem = {
  key: string;
  file: File;
  status: "pending" | "uploading" | "success" | "failed";
  error?: string;
  possibleDuplicate?: boolean;
};

const MAX_FILES = 10;

const MARKS = { pending: FileIcon, uploading: Loader2, success: CircleCheck, failed: CircleX };

/** The dialog uploads into a top folder: the one the page is in, or books. */
const topFolder = (folder: string) => {
  const top = folder.split("/")[0];
  return (STORAGE_CATEGORIES as readonly string[]).includes(top) ? top : STORAGE_CATEGORIES[0];
};

export default function UploadDialog({
  open,
  defaultFolder,
  onClose,
  onUploaded,
}: {
  open: boolean;
  defaultFolder: string;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const t = useTranslations("adminStorage.upload");
  const tCat = useTranslations("adminStorage.categories");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [folder, setFolder] = useState(topFolder(defaultFolder));
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // A new opening starts empty; what was there stays while the dialog fades.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setFolder(topFolder(defaultFolder));
      setQueue([]);
    }
  }

  const addFiles = useCallback((files: FileList | File[]) => {
    setQueue((prev) => {
      const next = [...prev];
      for (const file of Array.from(files)) {
        if (next.length >= MAX_FILES) break;
        next.push({ key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`, file, status: "pending" });
      }
      return next;
    });
  }, []);

  function removeFile(key: string) {
    setQueue((prev) => prev.filter((f) => f.key !== key));
  }

  async function submit() {
    const pending = queue.filter((f) => f.status === "pending" || f.status === "failed");
    if (pending.length === 0) return;
    setSubmitting(true);
    setQueue((prev) => prev.map((f) => (pending.some((p) => p.key === f.key) ? { ...f, status: "uploading", error: undefined } : f)));

    const result = await uploadStorageFilesAction(folder, pending.map((f) => f.file));
    setSubmitting(false);

    if (!result.ok) {
      setQueue((prev) => prev.map((f) => (pending.some((p) => p.key === f.key) ? { ...f, status: "failed", error: result.error.message } : f)));
      return;
    }

    setQueue((prev) => {
      const next = [...prev];
      result.data.forEach((r, i) => {
        const target = pending[i];
        if (!target) return;
        const idx = next.findIndex((f) => f.key === target.key);
        if (idx === -1) return;
        next[idx] = {
          ...next[idx],
          status: r.success ? "success" : "failed",
          error: r.error?.message,
          possibleDuplicate: !!r.possibleDuplicate,
        };
      });
      return next;
    });

    if (result.data.some((r) => r.success)) onUploaded();
  }

  const successCount = queue.filter((f) => f.status === "success").length;
  const failedCount = queue.filter((f) => f.status === "failed").length;
  const allDone = queue.length > 0 && queue.every((f) => f.status === "success" || f.status === "failed");
  const hasPending = queue.some((f) => f.status === "pending");

  return (
    <StorageDialogShell
      open={open}
      title={t("title")}
      size="l"
      busy={submitting}
      onClose={onClose}
      footer={
        <>
          {!allDone && (
            <button type="button" onClick={submit} disabled={submitting || !hasPending} className="adm-btn adm-btn--main">
              {submitting ? (
                <ButtonBusy label={t("uploading")} />
              ) : hasPending ? (
                t("uploadCount", { count: queue.filter((f) => f.status === "pending").length })
              ) : (
                t("uploadButton")
              )}
            </button>
          )}
          <button type="button" onClick={onClose} disabled={submitting} className="adm-link">
            {allDone ? t("close") : t("cancel")}
          </button>
        </>
      }
    >
      <FormSelect
        name=""
        label={t("destination")}
        value={folder}
        onChange={setFolder}
        disabled={submitting}
        options={STORAGE_CATEGORIES.map((c) => ({ value: c, label: tCat(c) }))}
      />
      <button
        type="button"
        className={`${DROPZONE_CLASS} mt-4`}
        data-over={dragActive || undefined}
        disabled={submitting}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
      >
        <UploadCloud aria-hidden="true" />
        <b>{t("dropHint")}</b>
        <small>{t("limit", { count: MAX_FILES })}</small>
      </button>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files?.length) addFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {queue.length > 0 && (
        <ul className="ains-list" aria-label={t("selected", { count: queue.length })}>
          {queue.map((item) => {
            const Mark = MARKS[item.status];
            const note =
              item.status === "failed" ? item.error : item.status === "success" && item.possibleDuplicate ? t("possibleDuplicate") : null;
            return (
              <li key={item.key} className="asys-queue" data-state={item.status}>
                <Mark aria-hidden="true" className={item.status === "uploading" ? "motion-safe:animate-spin" : undefined} />
                <div className="min-w-0">
                  <p className="adm-title" dir="auto">
                    {item.file.name}
                  </p>
                  <p className="adm-meta">
                    {formatBytes(item.file.size)}
                    {note && `, ${note}`}
                  </p>
                </div>
                {item.status !== "uploading" && (
                  <button type="button" className="adm-act" onClick={() => removeFile(item.key)} aria-label={`${t("removeFile")}: ${item.file.name}`} title={t("removeFile")}>
                    <X aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {allDone && (
        <p role="status" className={`mt-3 adm-word adm-word--${failedCount > 0 ? "bad" : "ok"}`}>
          {failedCount === 0
            ? t("successAll", { count: successCount })
            : successCount === 0
              ? t("failedAll")
              : t("successPartial", { success: successCount, total: queue.length, failed: failedCount })}
        </p>
      )}
    </StorageDialogShell>
  );
}
