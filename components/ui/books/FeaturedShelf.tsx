import { getTranslations } from "next-intl/server";
import { Eyebrow } from "@/components/about/primitives";

import BookCard from "@/components/ui/books/BookCard";
import { toBookCardList } from "@/lib/books/card-data";
import type { Book } from "@/lib/books";

/**
 * "Featured by PTEC Library" — the editorial shelf at the top of /books.
 *
 * It says who chose these books and stops there. The reader has no use for
 * `featured_position`, `featured_by` or the word "pinned", and the public view
 * does not even carry the curator's id (migration 0149 leaves `featured_by`
 * out of `books_with_stats` on purpose) — the credit is institutional, which
 * is both the truthful framing and the one that survives a staff change.
 *
 * Rendered only on the clean, unfiltered first page, below the results. A reader who has typed a
 * search or narrowed by department has told us what they want; leading with
 * something else would be the site talking over them. It is also why this
 * carries no JSON-LD of its own: these books are already in the page's
 * CollectionPage schema, and a second listing of the same URLs would be
 * duplicate structured data for a merchandising strip.
 *
 * The cards are the ordinary BookCard — same cover, title, author and metrics
 * as the collection above, because a reader should recognise them as the same
 * kind of thing. Only the section heading marks them as chosen.
 */
export default async function FeaturedShelf({
  books,
  locale,
}: {
  books: (Book & { reviewCount?: number })[];
  locale: string;
}) {
  if (books.length === 0) return null;
  const t = await getTranslations("books.featured");
  const km = locale === "km";

  // Below the results on the clean first page (the E-Books design): the
  // reader meets the collection first, then the librarians' picks. Named by
  // the eyebrow AND the heading, so the region still announces the library's
  // credit ("Featured by PTEC Library") before the line that sells it.
  return (
    <section aria-labelledby="featured-books-eyebrow featured-books-heading" className="page-container pb-16 pt-4 lg:pb-20">
      <Eyebrow id="featured-books-eyebrow" className="mb-2">
        {t("title")}
      </Eyebrow>
      <h2
        id="featured-books-heading"
        className={`font-record font-bold text-brand ${km ? "text-[30px] leading-[1.5] lg:text-[36px]" : "text-[34px] leading-tight lg:text-[44px]"}`}
      >
        {t("headingLead")} <span className="text-accent-text">{t("headingKey")}</span>
      </h2>
      <p className={`mt-2 max-w-[640px] text-[16px] text-text-muted ${km ? "font-kh leading-[1.85]" : "leading-relaxed"}`}>
        {t("intro")}
      </p>

      <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {toBookCardList(books).map((book) => (
          <li key={book.slug}>
            <BookCard book={book} variant="listing" />
          </li>
        ))}
      </ul>
    </section>
  );
}
