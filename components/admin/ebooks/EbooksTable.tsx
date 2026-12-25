"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp } from "lucide-react";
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
import { withUpdatedParams } from "@/lib/admin/ebooks-url";

/** A column head that sorts. `asc` and `desc` are keys of EBOOK_SORT_OPTIONS;
 *  a column with one order has only one of them. */
function SortableHead({ label, asc, desc, first = "asc" }: { label: string; asc?: string; desc?: string; first?: "asc" | "desc" }) {
  const searchParams = useSearchParams();
  const current = searchParams.get("sort") ?? "newest";
  const isAsc = asc !== undefined && current === asc;
  const isDesc = desc !== undefined && current === desc;
  const start = first === "desc" ? (desc ?? asc) : (asc ?? desc);
  const next = isAsc ? (desc ?? asc) : isDesc ? (asc ?? desc) : start;

  return (
    <th scope="col" aria-sort={isAsc ? "ascending" : isDesc ? "descending" : undefined}>
      <Link href={withUpdatedParams(searchParams, { sort: next })} scroll={false} className="ebk-sort">
        {label}
        {isAsc ? <ArrowUp aria-hidden="true" /> : isDesc ? <ArrowDown aria-hidden="true" /> : null}
      </Link>
    </th>
  );
}

/** The collection as a table. Where it does not fit, EbookBlocks takes over
 *  (container query in app/admin-ebooks.css). */
export default function EbooksTable({
  rows,
  selectedIds,
  busyId,
  onToggleSelect,
  onToggleSelectAll,
  canWrite,
  actions,
}: EbookRowsProps & { onToggleSelectAll: () => void }) {
  const t = useTranslations("adminEbooks.table");
  const locale = useLocale();

  return (
    <table className={`adm-table ebk-table${canWrite ? " ebk-table--pick" : ""}`}>
      <caption className="sr-only">{t("caption")}</caption>
      <thead>
        <tr>
          {canWrite && (
            <th scope="col">
              <label className="ebk-check">
                <input type="checkbox" checked={selectedIds.size === rows.length} onChange={onToggleSelectAll} />
                <span className="sr-only">{t("selectAll")}</span>
              </label>
            </th>
          )}
          <SortableHead label={t("document")} asc="title-asc" desc="title-desc" />
          <th scope="col">{t("department")}</th>
          <SortableHead label={t("year")} asc="year-asc" desc="year-desc" first="desc" />
          <th scope="col">{t("statusCol")}</th>
          <SortableHead label={t("engagement")} desc="most-downloaded" />
          <SortableHead label={t("updated")} desc="updated" />
          <th scope="col">
            <span className="sr-only">{t("actionsCol")}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((book) => {
          const busy = busyId === book.id;
          return (
            <tr key={book.id} data-selected={selectedIds.has(book.id) || undefined} aria-busy={busy || undefined}>
              {canWrite && (
                <td>
                  <label className="ebk-check">
                    <input type="checkbox" checked={selectedIds.has(book.id)} onChange={() => onToggleSelect(book.id)} />
                    <span className="sr-only">{t("selectOne", { title: book.title })}</span>
                  </label>
                </td>
              )}
              <td>
                <div className="ebk-doc">
                  <EbookCover coverUrl={book.coverUrl} title={book.title} />
                  <div>
                    <BookTitle book={book} canWrite={canWrite} />
                    <div className="ebk-author" dir="auto">
                      {book.author ?? t("noAuthor")}
                    </div>
                    <BookFile book={book} />
                    <BookIssues book={book} />
                  </div>
                </div>
              </td>
              <td className="ebk-soft">{book.department ?? "–"}</td>
              <td className="ebk-soft">{book.year ?? "–"}</td>
              <td>
                <BookStatus book={book} />
              </td>
              <td>
                <BookEngagement book={book} />
              </td>
              <td className="ebk-soft ebk-date">{bookDate(book.updatedAt ?? book.createdAt, locale)}</td>
              <td>
                <BookActions book={book} busy={busy} canWrite={canWrite} actions={actions} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
