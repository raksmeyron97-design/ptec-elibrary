"use client";

import { useTranslations } from "next-intl";
import { formatBytes } from "@/lib/admin/storage-shared";
import FileThumb from "./FileThumb";
import StorageItemMenu from "./StorageItemMenu";
import type { FileListProps } from "./StorageTable";

export default function StorageGrid({ files, selected, onToggleSelect, onOpenDetails, onItemIntent, canWrite, busyKeys }: FileListProps) {
  const t = useTranslations("adminStorage");
  return (
    <ul className="asys-grid">
      {files.map((file) => (
        <li key={file.storageKey} data-on={selected.has(file.storageKey) || undefined}>
          {/* The name below opens the same details; the picture is a larger
              target for the mouse, not a second stop for the keyboard. */}
          <button type="button" className="asys-shot" tabIndex={-1} aria-hidden="true" onClick={() => onOpenDetails(file)}>
            <FileThumb file={file} />
          </button>
          <button type="button" className="adm-title" onClick={() => onOpenDetails(file)} dir="auto">
            {file.originalName}
          </button>
          <div className="asys-shot-foot">
            {file.id && (
              <label className="asys-tick">
                <input
                  type="checkbox"
                  checked={selected.has(file.storageKey)}
                  onChange={() => onToggleSelect(file.storageKey)}
                  aria-label={t("table.selectFile", { name: file.originalName })}
                />
              </label>
            )}
            <span className="adm-meta">{formatBytes(file.size)}</span>
            {file.id && (
              <StorageItemMenu file={file} canWrite={canWrite} busy={busyKeys.has(file.storageKey)} onIntent={(intent) => onItemIntent(file, intent)} />
            )}
          </div>
          {file.indexed === false && <p className="adm-word adm-word--wait">{t("status.unindexed")}</p>}
        </li>
      ))}
    </ul>
  );
}
