import { createServiceClient } from "@/lib/supabase/server";
import { mapRowToBook } from "@/lib/books";
import { rankRelated, type RelatedCandidate, type RelatedReason } from "@/lib/discovery/related-score";
import SmartBookCover from "@/components/ui/books/SmartBookCover";
import { toBookCardData, type BookCardData } from "@/lib/books/card-data";
import { getTranslations } from 'next-intl/server';
import { Link } from "@/i18n/navigation";

interface RelatedBooksProps {
  currentSlug: string;
  department: string;
  category: string;
  /** Names as displayed; identity is exact normalized equality, never fuzzy. */
  authors?: string[];
  language?: string | null;
  tags?: string[];
  /** The book's subject hub, when it resolves: names the shelf ("More in …")
   *  and gives it a View all link. Without one the heading stays generic. */
  subjectLink?: { label: string; href: string } | null;
}

const SELECT_COLS = `
  id, title, slug, description,
  cover_color, cover_url,
  language, department, pages, published_at, isbn, rating, tags,
  download_count, view_count,
  authors ( name, bio ),
  categories ( name ),
  book_files ( id, format, file_url, file_size_kb )
` as const;

const SELECT_COLS_CATEGORY = SELECT_COLS.replace("categories ( name )", "categories!inner ( name )");
const SELECT_COLS_AUTHOR = SELECT_COLS.replace("authors ( name, bio )", "authors!inner ( name, bio )");

const POOL_LIMIT = 18;
const AUTHOR_POOL_LIMIT = 12;
// One row of six on desktop; the same six scroll sideways on a phone.
const SHOWN = 6;

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Two bounded pools — the same department (or category when the department
 * is empty) and the same author — ranked by lib/discovery/related-score:
 * subject > author > shared tags > language > type, popularity only as a
 * tie-break. The caption under the rail names the signals that put a book
 * there, so "related" is a claim the reader can check.
 */
export default async function RelatedBooks({
  currentSlug,
  department,
  category,
  authors = [],
  language = null,
  tags = [],
  subjectLink = null,
}: RelatedBooksProps) {
  const t = await getTranslations('bookDetail');
  const supabase = createServiceClient();

  const published = (columns: string) =>
    supabase.from("books").select(columns).eq("is_published", true).neq("slug", currentSlug);

  const authorNames = authors.flatMap((a) => (a.trim() ? [a.trim()] : []));
  const [byDepartment, byAuthor] = await Promise.all([
    department
      ? published(SELECT_COLS).eq("department", department).order("download_count", { ascending: false }).limit(POOL_LIMIT)
      : published(SELECT_COLS_CATEGORY).eq("categories.name", category).order("download_count", { ascending: false }).limit(POOL_LIMIT),
    authorNames.length
      ? published(SELECT_COLS_AUTHOR).in("authors.name", authorNames).order("download_count", { ascending: false }).limit(AUTHOR_POOL_LIMIT)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  let pool: any[] = [...((byDepartment.data as any[] | null) ?? []), ...((byAuthor.data as any[] | null) ?? [])];
  if (pool.length === 0 && department) {
    const { data } = await published(SELECT_COLS_CATEGORY).eq("categories.name", category).order("download_count", { ascending: false }).limit(POOL_LIMIT);
    pool = (data as any[] | null) ?? [];
  }
  if (pool.length === 0) return null;

  const candidates: RelatedCandidate<any>[] = pool.map((row) => ({
    id: row.id,
    type: "book",
    subject: row.categories?.name ?? row.department ?? null,
    authors: row.authors?.name ? [row.authors.name] : [],
    keywords: Array.isArray(row.tags) ? row.tags : [],
    language: row.language ?? null,
    popularity: row.download_count ?? 0,
    item: row,
  }));

  const ranked = rankRelated(
    { id: "current", type: "book", subject: category || department, authors: authorNames, keywords: tags, language },
    candidates,
    SHOWN,
  );
  if (ranked.length === 0) return null;

  const reasons = new Set<RelatedReason>();
  for (const r of ranked) for (const reason of r.reasons) if (reason !== "type" && reason !== "language") reasons.add(reason);

  return (
    <section
      id="related"
      aria-labelledby="related-heading"
      className="bkp-section"
    >
      <div className="bkp-head">
        <h2 id="related-heading">
          {subjectLink ? t("moreIn", { subject: subjectLink.label }) : t("relatedBooks")}
        </h2>
        {subjectLink && (
          <Link
            href={subjectLink.href}
            className="bkp-link"
          >
            {t("viewAll")}
          </Link>
        )}
      </div>
      {/* "Related" is a claim the reader can check: the signals that put
          these books here. */}
      {reasons.size > 0 && (
        <p className="bkp-small">
          {[...reasons].map((reason) => t(`relatedReason.${reason}`)).join(" · ")}
        </p>
      )}
      <ul className="bkp-books">
        {ranked.map(({ item }) => {
          const book = toBookCardData(mapRowToBook(item));
          return (
            <li key={book.slug}>
              <RelatedBookTile book={book} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Cover, title (cut after three lines, whole in its tooltip) and author. */
function RelatedBookTile({ book }: { book: BookCardData }) {
  return (
    <Link href={`/books/${book.slug}`} prefetch={false} title={book.title}>
      <span className="bkp-thumb">
        <SmartBookCover
          coverUrl={book.coverUrl}
          title={book.title}
          author={book.author}
          category={book.category || book.department}
          seed={book.slug}
          variant="card"
          alt=""
          // The slot: 120px in the phone's scroll row, at most 160px from `lg`.
          sizes="(max-width: 1023px) 120px, 160px"
        />
      </span>
      <strong>
        {book.title}
      </strong>
      {book.author && book.author !== "Unknown" && (
        <small>{book.author}</small>
      )}
    </Link>
  );
}
