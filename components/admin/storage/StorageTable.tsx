"use client";

import { useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Download, Pencil, Trash2 } from "lucide-react";
import type { StorageFile } from "@/lib/types/storage";
import { adminStorageDownloadHref, formatBytes } from "@/lib/admin/storage-shared";
import { dateTimeFormat } from "@/components/admin/dashboard/formatters";
import FileThumb from "./FileThumb";
import StorageItemMenu, { type StorageItemIntent } from "./StorageItemMenu";
import { folderLabel } from "./folders";
import type { SortBy, SortOrder } from "./StorageToolbar";

export type FileListProps = {
  files: StorageFile[];
  selected: Set<string>;
  onToggleSelect: (storageKey: string) => void;
  onOpenDetails: (file: StorageFile) => void;
  onItemIntent: (file: StorageFile, intent: StorageItemIntent) => void;
  canWrite: boolean;
  busyKeys: Set<string>;
};

/** A header that sorts. `aria-sort` on the cell is what a screen reader
 *  announces; the dropdown above drives the same state. */
function SortableTh({
  column,
  label,
  sortBy,
  order,
  onSort,
}: {
  column: SortBy;
  label: string;
  sortBy: SortBy;
  order: SortOrder;
  onSort: (sortBy: SortBy, order: SortOrder) => void;
}) {
  const t = useTranslations("adminStorage.table");
  const active = sortBy === column;
  const next: SortOrder = active && order === "asc" ? "desc" : "asc";
  const Icon = order === "asc" ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={active ? (order === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="asys-sort" onClick={() => onSort(column, next)} aria-label={t(next === "asc" ? "sortAscBy" : "sortDescBy", { column: label })}>
        {label}
        {active && <Icon aria-hidden="true" />}
      </button>
    </th>
  );
}

export default function StorageTable({
  files,
  selected,
  onToggleSelect,
  onToggleSelectAll,
  onOpenDetails,
  onItemIntent,
  canWrite,
  busyKeys,
  uploaderNames,
  showFolder,
  sortBy,
  order,
  onSort,
}: FileListProps & {
  onToggleSelectAll: () => void;
  /** Id → name; empty for a deleted account, absent while it is looked up. */
  uploaderNames: Record<string, string>;
  /** The files come from all over the library: say where each one is. */
  showFolder: boolean;
  sortBy: SortBy;
  order: SortOrder;
  onSort: (sortBy: SortBy, order: SortOrder) => void;
}) {
  const t = useTranslations("adminStorage.table");
  const tStatus = useTranslations("adminStorage.status");
  const tActions = useTranslations("adminStorage.actions");
  const tCat = useTranslations("adminStorage.categories");
  const tExt = useTranslations("adminStorage.extensions");
  const day = dateTimeFormat(useLocale(), { day: "numeric", month: "short", year: "numeric" });
  const allRef = useRef<HTMLInputElement>(null);

  const selectable = files.filter((f) => f.id);
  const ticked = selectable.filter((f) => selected.has(f.storageKey)).length;
  const all = selectable.length > 0 && ticked === selectable.length;
  const some = ticked > 0 && !all;
  // `indeterminate` has no React prop.
  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = some;
  }, [some]);

  const type = (f: StorageFile) => (tExt.has(f.extension as never) ? tExt(f.extension as never) : f.extension.toUpperCase());
  const who = (f: StorageFile) => (f.uploadedBy ? uploaderNames[f.uploadedBy] || t("unknownUploader") : "–");

  return (
    <table className="adm-table asys-files">
      <caption className="sr-only">{t("caption")}</caption>
      <thead>
        <tr>
          <th scope="col">
            <label className="asys-tick">
              <input
                ref={allRef}
                type="checkbox"
                checked={all}
                onChange={onToggleSelectAll}
                aria-label={some ? t("selectAllPartial", { count: ticked }) : t("selectAll")}
                disabled={selectable.length === 0}
              />
            </label>
          </th>
          <SortableTh column="name" label={t("name")} sortBy={sortBy} order={order} onSort={onSort} />
          <th scope="col">{t("type")}</th>
          <SortableTh column="size" label={t("size")} sortBy={sortBy} order={order} onSort={onSort} />
          <th scope="col">{t("uploadedBy")}</th>
          <SortableTh column="modified" label={t("modified")} sortBy={sortBy} order={order} onSort={onSort} />
          <th scope="col">
            <span className="sr-only">{t("actions")}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {files.map((file) => {
          const busy = busyKeys.has(file.storageKey);
          const place = showFolder ? folderLabel(file.folder, tCat) : null;
          return (
            <tr key={file.storageKey} data-on={selected.has(file.storageKey) || undefined} aria-busy={busy || undefined}>
              <td>
                {file.id && (
                  <label className="asys-tick">
                    <input
                      type="checkbox"
                      checked={selected.has(file.storageKey)}
                      onChange={() => onToggleSelect(file.storageKey)}
                      aria-label={t("selectFile", { name: file.originalName })}
                    />
                  </label>
                )}
              </td>
              <td>
                <div className="asys-file">
                  <FileThumb file={file} />
                  <div className="min-w-0">
                    <button type="button" className="adm-title" onClick={() => onOpenDetails(file)} dir="auto">
                      {file.originalName}
                    </button>
                    {place && <p className="adm-meta">{place}</p>}
                    {file.indexed === false && <p className="adm-word adm-word--wait">{tStatus("unindexed")}</p>}
                    <p className="adm-meta asys-phone">
                      {type(file)}, {formatBytes(file.size)}, {day.format(new Date(file.updatedAt))}
                    </p>
                  </div>
                </div>
              </td>
              <td>{type(file)}</td>
              <td className="tabular-nums">{formatBytes(file.size)}</td>
              <td>{who(file)}</td>
              <td>{day.format(new Date(file.updatedAt))}</td>
              <td>
                {file.id && (
                  <div className="ains-rowacts">
                    {/* The app's own proxy route: it checks access again, and the
                        storage service's address never reaches the browser. */}
                    <a className="adm-act" href={adminStorageDownloadHref(file.storageKey)} aria-label={`${tActions("download")}: ${file.originalName}`} title={tActions("download")}>
                      <Download aria-hidden="true" />
                    </a>
                    {canWrite && (
                      <>
                        <button type="button" className="adm-act" disabled={busy} onClick={() => onItemIntent(file, "rename")} aria-label={`${tActions("rename")}: ${file.originalName}`} title={tActions("rename")}>
                          <Pencil aria-hidden="true" />
                        </button>
                        <button type="button" className="adm-act adm-act--danger" disabled={busy} onClick={() => onItemIntent(file, "trash")} aria-label={`${tActions("trash")}: ${file.originalName}`} title={tActions("trash")}>
                          <Trash2 aria-hidden="true" />
                        </button>
                      </>
                    )}
                    <StorageItemMenu file={file} canWrite={canWrite} busy={busy} onIntent={(intent) => onItemIntent(file, intent)} />
                  </div>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
