"use client";

import { useLocale, useTranslations } from "next-intl";
import { bookDate } from "@/components/admin/ebooks/dates";
import EbookCover from "@/components/admin/ebooks/EbookCover";
import {
  BookActions,
  BookEngagement,
  BookFile,
  BookIssues,
  BookStatus,
  BookTitle,
  type EbookRowsProps,
} from "@/components/admin/ebooks/EbookRowParts";

/** The same list where the table does not fit: one block for each book. */
export default function EbookBlocks({ rows, selectedIds, busyId, onToggleSelect, canWrite, actions }: EbookRowsProps) {
  const t = useTranslations("adminEbooks.table");
  const locale = useLocale();

  return (
    <ul className="ebk-blocks" aria-label={t("caption")}>
      {rows.map((book) => {
        const busy = busyId === book.id;
        return (
          <li key={book.id} data-selected={selectedIds.has(book.id) || undefined} aria-busy={busy || undefined}>
            {canWrite && (
              <label className="ebk-check">
                <input type="checkbox" checked={selectedIds.has(book.id)} onChange={() => onToggleSelect(book.id)} />
                <span className="sr-only">{t("selectOne", { title: book.title })}</span>
              </label>
            )}
            <EbookCover coverUrl={book.coverUrl} title={book.title} />
            <div className="ebk-block-text">
              <BookTitle book={book} canWrite={canWrite} />
              <div className="ebk-author" dir="auto">
                {book.author ?? t("noAuthor")}
              </div>
              <div className="adm-meta">
                {[book.department ?? t("noDepartment"), book.year ?? t("noYear")].join(" · ")}
              </div>
              <BookFile book={book} />
              <BookIssues book={book} />
              <BookStatus book={book} />
              <BookEngagement book={book} />
              <div className="ebk-block-foot">
                <span className="adm-meta">{t("updatedOn", { date: bookDate(book.updatedAt ?? book.createdAt, locale) ?? "–" })}</span>
                <BookActions book={book} busy={busy} canWrite={canWrite} actions={actions} />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
