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
// One row of five on desktop; the same five scroll sideways on a phone.
const SHOWN = 5;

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
      className="mt-14 scroll-mt-28 border-t border-divider pt-10 lg:mt-18 lg:scroll-mt-8"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="related-heading" className="text-[20px] font-semibold leading-[1.5] text-text-heading lg:text-[22px]">
          {subjectLink ? t("moreIn", { subject: subjectLink.label }) : t("relatedBooks")}
        </h2>
        {subjectLink && (
          <Link
            href={subjectLink.href}
            className="focus-field inline-flex min-h-11 items-center text-[14px] font-medium text-brand hover:underline lg:min-h-0"
          >
            {t("viewAll")}
          </Link>
        )}
      </div>
      {/* "Related" is a claim the reader can check: the signals that put
          these books here. */}
      {reasons.size > 0 && (
        <p className="mt-1 text-[13px] text-text-muted">
          {[...reasons].map((reason) => t(`relatedReason.${reason}`)).join(" · ")}
        </p>
      )}
      <ul className="-mx-[var(--page-gutter)] mt-6 flex snap-x gap-4 overflow-x-auto px-[var(--page-gutter)] pb-2 lg:mx-0 lg:grid lg:grid-cols-5 lg:gap-6 lg:overflow-visible lg:px-0 lg:pb-0">
        {ranked.map(({ item }) => {
          const book = toBookCardData(mapRowToBook(item));
          return (
            <li key={book.slug} className="w-32 shrink-0 snap-start lg:w-auto">
              <RelatedBookTile book={book} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Cover, title (two lines at most) and author — no counters. */
function RelatedBookTile({ book }: { book: BookCardData }) {
  return (
    <Link href={`/books/${book.slug}`} prefetch={false} className="focus-field group flex flex-col gap-2.5 rounded-md">
      <span className="relative block aspect-[3/4] w-full overflow-hidden rounded-md bg-paper shadow-[0_1px_2px_rgba(11,21,48,0.06),0_6px_16px_rgba(11,21,48,0.10)]">
        <SmartBookCover
          coverUrl={book.coverUrl}
          title={book.title}
          author={book.author}
          category={book.category || book.department}
          seed={book.slug}
          variant="card"
          alt=""
          // The slot: 128px in the phone's scroll row, a fifth of the
          // 1136px content column (less four 24px gaps) from `lg`.
          sizes="(max-width: 1023px) 128px, 208px"
        />
      </span>
      <span className="line-clamp-2 text-[14px] font-semibold leading-[1.6] text-text-heading group-hover:text-brand">
        {book.title}
      </span>
      {book.author && book.author !== "Unknown" && (
        <span className="-mt-1.5 line-clamp-1 text-[13px] leading-[1.6] text-text-muted">{book.author}</span>
      )}
    </Link>
  );
}
