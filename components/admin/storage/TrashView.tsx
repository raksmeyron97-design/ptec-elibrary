"use client";

import { useLocale, useTranslations } from "next-intl";
import { RotateCcw, Trash2 } from "lucide-react";
import type { StorageFile } from "@/lib/types/storage";
import { formatBytes } from "@/lib/admin/storage-shared";
import { dateTimeFormat } from "@/components/admin/dashboard/formatters";
import { Nothing } from "@/components/admin/insights/parts";
import FileThumb from "./FileThumb";
import { folderLabel } from "./folders";

export default function TrashView({
  items,
  trashRetentionDays,
  canWrite,
  canPurge,
  busyIds,
  onRestore,
  onPurge,
  hasMore,
  onLoadMore,
  loadingMore,
}: {
  items: StorageFile[];
  trashRetentionDays: number;
  canWrite: boolean;
  canPurge: boolean;
  busyIds: Set<string>;
  onRestore: (id: string) => void;
  onPurge: (file: StorageFile) => void;
  hasMore: boolean;
  onLoadMore: () => void;
  loadingMore: boolean;
}) {
  const t = useTranslations("adminStorage.trashView");
  const tStates = useTranslations("adminStorage.states");
  const tCat = useTranslations("adminStorage.categories");
  const day = dateTimeFormat(useLocale(), { day: "numeric", month: "short", year: "numeric" });

  if (items.length === 0) return <Nothing title={t("empty")} />;

  return (
    <div className="adm-swap">
      <p className="ains-note">{t("retentionNotice", { days: trashRetentionDays })}</p>
      <ul className="ains-list">
        {items.map((file) => {
          const busy = busyIds.has(file.id ?? "");
          return (
            <li key={file.id} aria-busy={busy || undefined}>
              <FileThumb file={file} />
              <div className="min-w-0">
                <p className="adm-title" dir="auto">
                  {file.originalName}
                </p>
                <p className="adm-meta">
                  {folderLabel(file.folder, tCat)}, {formatBytes(file.size)}
                </p>
                <p className="adm-meta">{t("since", { date: day.format(new Date(file.deletedAt ?? file.updatedAt)) })}</p>
              </div>
              <div className="ains-rowacts">
                {canWrite && (
                  <button type="button" className="adm-link" disabled={busy} onClick={() => file.id && onRestore(file.id)}>
                    <RotateCcw aria-hidden="true" />
                    {t("restore")}
                  </button>
                )}
                {canPurge && (
                  <button
                    type="button"
                    className="adm-act adm-act--danger"
                    disabled={busy}
                    onClick={() => onPurge(file)}
                    aria-label={`${t("deletePermanently")}: ${file.originalName}`}
                    title={t("deletePermanently")}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <button type="button" onClick={onLoadMore} disabled={loadingMore} className="adm-btn asys-more">
          {loadingMore ? tStates("loadingMore") : tStates("loadMore")}
        </button>
      )}
    </div>
  );
}
