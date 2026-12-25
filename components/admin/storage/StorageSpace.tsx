"use client";

import { useLocale, useTranslations } from "next-intl";
import type { StorageSummary } from "@/lib/types/storage";
import { formatBytes } from "@/lib/admin/storage-shared";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { Nothing, SectionHead } from "@/components/admin/insights/parts";
import { folderLabel, spaceByShelf } from "./folders";

/** Enough to find a runaway upload, short enough to read. */
const BIGGEST_FOLDER_LIMIT = 8;

/** Where the space goes: the whole disk as one bar, then the shelves and the
 *  largest single folders. Choosing one opens it among the files. */
export default function StorageSpace({ summary, onOpenFolder }: { summary: StorageSummary; onOpenFolder: (folder: string) => void }) {
  const t = useTranslations("adminStorage.overview");
  const tCat = useTranslations("adminStorage.categories");
  const nf = numberFormat(useLocale());

  const { diskTotalBytes: total, diskFreeBytes: free } = summary;
  /* Used is TOTAL − FREE, not the index total: the index knows the library's
     own files and nothing else on the volume, so it would hide a nearly full
     disk. */
  const used = total != null && free != null ? total - free : null;
  const files = summary.totals.bytes;
  const other = used == null ? 0 : Math.max(0, used - files);
  const parts = [
    { key: "library", bytes: files, color: "var(--ptec-series-views)" },
    { key: "other", bytes: other, color: "var(--ptec-series-downloads)" },
    { key: "free", bytes: free ?? 0, color: "#D6DAE0" },
  ] as const;

  const shelves = spaceByShelf(summary.categories);
  const most = Math.max(1, ...shelves.map((s) => s.bytes));
  const biggest = [...summary.categories].sort((a, b) => b.bytes - a.bytes).slice(0, BIGGEST_FOLDER_LIMIT);
  const name = (folder: string) => folderLabel(folder, tCat);

  return (
    <div className="adm-swap">
      <section className="pt-6" aria-labelledby="storage-disk">
        <SectionHead id="storage-disk" title={t("capacity")} />
        {total != null && total > 0 && used != null ? (
          <>
            <div className="asys-disk" aria-hidden="true">
              {parts.slice(0, 2).map((part) => (
                <i key={part.key} style={{ width: `${(part.bytes / total) * 100}%`, background: part.color }} />
              ))}
            </div>
            <ul className="asys-disk-legend">
              {parts.map((part) => (
                <li key={part.key}>
                  <i style={{ background: part.color }} aria-hidden="true" />
                  {t(`disk.${part.key}`)}
                  <b>{formatBytes(part.bytes)}</b>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="adm-meta mt-2">{t("capacityUnknown")}</p>
        )}
      </section>

      {shelves.length === 0 ? (
        <Nothing title={t("noCategoryData")} />
      ) : (
        <div className="ains-half">
          <section aria-labelledby="storage-shelves">
            <SectionHead id="storage-shelves" title={t("categoriesTitle")} />
            <ul className="ains-bars asys-shelves">
              {shelves.map((shelf) => (
                <li key={shelf.folder}>
                  <button type="button" onClick={() => onOpenFolder(shelf.folder)}>
                    <span>
                      {name(shelf.folder)}
                      <small>{t("filesCount", { count: nf.format(shelf.files), n: shelf.files })}</small>
                    </span>
                    <b>{formatBytes(shelf.bytes)}</b>
                  </button>
                  <span className="ains-bar" aria-hidden="true">
                    <i style={{ width: `${Math.max(1, (shelf.bytes / most) * 100)}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="storage-biggest">
            <SectionHead id="storage-biggest" title={t("biggestFolders")} note={t("biggestFoldersHint")} />
            <ul className="ains-list">
              {biggest.map((c) => (
                <li key={c.folder}>
                  <div className="min-w-0">
                    <button type="button" className="asys-folder-link" onClick={() => onOpenFolder(c.folder)}>
                      {name(c.folder)}
                    </button>
                    <p className="adm-meta">{t("filesCount", { count: nf.format(c.files), n: c.files })}</p>
                  </div>
                  <b className="tabular-nums">{formatBytes(c.bytes)}</b>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
      <p className="ains-note">{t("indexOnlyNotice")}</p>
    </div>
  );
}
