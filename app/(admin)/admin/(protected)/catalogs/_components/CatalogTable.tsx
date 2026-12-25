import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { computeCopyStats, getCatalogAvailability, type CatalogAvailability } from "@/lib/catalog";
import { copyLocations, unshelvedCount } from "@/lib/catalogs/copy-location";
import {
  DEFAULT_REVIEW_QUERY,
  reviewQueueOf,
  reviewRecordHref,
  statusOf,
  type ReviewRow,
} from "@/lib/catalogs/review";
import { openTasks, type ReviewTask } from "@/lib/catalogs/review-tasks";
import type { BookWithCopies } from "./list-query";
import CatalogAdminActions from "./CatalogAdminActions";
import CatalogBookCell from "./CatalogBookCell";
import { REVIEW_WORD } from "./words";

const AVAILABILITY_WORD: Record<CatalogAvailability, string> = {
  available: "adm-word--ok",
  reference_only: "adm-word--plain",
  on_loan: "adm-word--wait",
  processing: "adm-word--plain",
  unavailable: "adm-word--bad",
  no_copies: "adm-word--wait",
};

/** The books. Below the width the columns need, each row becomes a block. */
export default async function CatalogTable({
  books,
  review,
  kohaOn,
}: {
  books: BookWithCopies[];
  /** null while the review is off, or its state could not be read. */
  review: { rows: ReadonlyMap<string, ReviewRow>; tasksById: ReadonlyMap<string, ReviewTask[]> } | null;
  kohaOn: boolean;
}) {
  const tl = await getTranslations("adminCatalog.list");
  const tr = await getTranslations("adminCatalog.review");
  const nf = numberFormat(await getLocale());
  return (
    <div className="cat-list">
      <table className="adm-table cat-table cat-books">
        <caption className="sr-only">{tl("caption")}</caption>
        {/* "Call number", not "DDC": for a Koha record the column holds the best
            copy's call number (lib/koha/projection.ts). "Location" is the copies'
            Koha shelves: the book-level field Koha never syncs is not shown as if
            it were the shelf. */}
        <thead>
          <tr>
            <th scope="col">{tl("colBook")}</th>
            <th scope="col">{tl("colCategory")}</th>
            <th scope="col">{tl("colCallNumber")}</th>
            <th scope="col">{tl("colLocation")}</th>
            <th scope="col">{tl("colAvailability")}</th>
            {review && <th scope="col">{tl("colReview")}</th>}
            <th scope="col">
              <span className="sr-only">{tl("colActions")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {books.map((book) => {
            const stats = computeCopyStats(book.catalog_copies);
            const availability = getCatalogAvailability(stats);
            const groups = copyLocations(book.catalog_copies);
            const unshelved = unshelvedCount(groups);
            const queue = review ? reviewQueueOf(book.language) : null;
            const reviewHref = queue ? reviewRecordHref(book.id, { ...DEFAULT_REVIEW_QUERY, language: queue }) : null;
            const status = statusOf(review?.rows.get(book.id) ?? null);
            const statusWord = <span className={`adm-word ${REVIEW_WORD[status]}`}>{tr(`status.${status}`)}</span>;
            return (
              <tr key={book.id} data-off={!book.is_active || undefined}>
                <td className="cat-cell-book">
                  <CatalogBookCell
                    book={{
                      title: book.title,
                      author: book.author,
                      isbn: book.isbn,
                      cover: book.cover_url,
                      seed: book.slug,
                      category: book.category,
                      listed: book.is_active,
                    }}
                  />
                </td>
                <td data-label={tl("colCategory")}>{book.category ?? <span className="adm-meta">{tl("none")}</span>}</td>
                <td data-label={tl("colCallNumber")} className="cat-code">
                  {book.ddc ?? <span className="adm-meta">{tl("none")}</span>}
                </td>
                {/* From the copies, as Koha holds them. */}
                <td data-label={tl("colLocation")}>
                  {groups.length === 0 ? (
                    <span className="adm-meta">{tl("none")}</span>
                  ) : (
                    <ul>
                      {groups
                        .filter((g) => g.shelf !== null)
                        .slice(0, 2)
                        .map((g) => (
                          <li key={`${g.library}|${g.shelf}`}>
                            <span className="cat-code">
                              {g.shelf}
                              {g.count > 1 && ` ×${nf.format(g.count)}`}
                            </span>
                            {g.library && <span className="adm-meta cat-block">{g.library}</span>}
                          </li>
                        ))}
                      {unshelved > 0 && <li className="adm-meta">{tl("noShelf", { count: unshelved })}</li>}
                    </ul>
                  )}
                </td>
                <td data-label={tl("colAvailability")}>
                  <span className={`adm-word ${AVAILABILITY_WORD[availability]}`}>{tl(`availability.${availability}`)}</span>
                  {stats.total > 0 && (
                    <span className="adm-meta cat-block">
                      {tl("copiesOf", { a: nf.format(stats.available), b: nf.format(stats.total), total: stats.total })}
                    </span>
                  )}
                </td>
                {review && (
                  <td data-label={tl("colReview")}>
                    {reviewHref ? <Link href={reviewHref} className="cat-word-link">{statusWord}</Link> : statusWord}
                    <span className="adm-meta cat-block">
                      {tl("tasks", { count: openTasks(review.tasksById.get(book.id) ?? []).length })}
                    </span>
                  </td>
                )}
                <td className="cat-cell-acts">
                  <CatalogAdminActions
                    book={{
                      id: book.id,
                      slug: book.slug,
                      title: book.title,
                      author: book.author,
                      isbn: book.isbn,
                      callNumber: book.ddc,
                      shelf: book.shelf_location,
                      kohaId: book.koha_biblio_id ?? null,
                      listed: book.is_active,
                    }}
                    reviewHref={reviewHref}
                    kohaOwned={kohaOn && book.koha_biblio_id != null}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
