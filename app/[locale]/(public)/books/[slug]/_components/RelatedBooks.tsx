import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import SmartBookCover from "@/components/ui/books/SmartBookCover";
import { mapRowToBook } from "@/lib/books";
import { toBookCardData, type BookCardData } from "@/lib/books/card-data";
import { rankRelated } from "@/lib/discovery/related-score";
import { createServiceClient } from "@/lib/supabase/server";
import RelatedTabs from "./RelatedTabs";

interface RelatedBooksProps {
  bookId: string | null;
  currentSlug: string;
  department: string;
  category: string;
  /** Names as displayed; identity is exact equality, never fuzzy. */
  authors?: string[];
  language?: string | null;
  tags?: string[];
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
// One row of six on desktop; the same six scroll sideways on a phone.
const SHOWN = 6;

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Three reasons a book is near this one, each in its own tab so the reader
 * knows which: the same people opened it (content_co_readers, counted every
 * night and only from three readers up), it is filed under the same subject,
 * or the same person wrote it. A reason with no books has no tab.
 */
export default async function RelatedBooks({
  bookId,
  currentSlug,
  department,
  category,
  authors = [],
  language = null,
  tags = [],
}: RelatedBooksProps) {
  const t = await getTranslations("bookDetail");
  const db = createServiceClient();
  const published = (columns: string) =>
    db.from("books").select(columns).eq("is_published", true).neq("slug", currentSlug);
  const rows = async (query: PromiseLike<{ data: unknown }>) => ((await query).data as any[] | null) ?? [];

  const alsoRead = async () => {
    if (!bookId) return [];
    const { data } = await db
      .from("content_co_readers")
      .select("other_id")
      .eq("content_type", "book")
      .eq("content_id", bookId)
      .eq("other_type", "book")
      .order("readers", { ascending: false })
      .order("other_id")
      .limit(POOL_LIMIT);
    const ids = (data ?? []).map((pair) => pair.other_id as string);
    if (ids.length === 0) return [];
    // The nightly count does not know what has been unpublished since.
    const found = await rows(published(SELECT_COLS).in("id", ids));
    return found.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).slice(0, SHOWN);
  };

  const sameSubject = async () => {
    const popular = { ascending: false } as const;
    let pool = category
      ? await rows(published(SELECT_COLS_CATEGORY).eq("categories.name", category).order("view_count", popular).limit(POOL_LIMIT))
      : [];
    if (pool.length === 0 && department) {
      pool = await rows(published(SELECT_COLS).eq("department", department).order("view_count", popular).limit(POOL_LIMIT));
    }
    // Within the subject: shared tags and language first, popularity last.
    return rankRelated(
      { id: "current", type: "book", keywords: tags, language },
      pool.map((row) => ({
        id: row.id,
        type: "book",
        keywords: Array.isArray(row.tags) ? row.tags : [],
        language: row.language ?? null,
        popularity: row.view_count ?? 0,
        item: row,
      })),
      SHOWN,
    ).map((hit) => hit.item);
  };

  const names = authors.map((name) => name.trim()).filter(Boolean);
  const sameAuthor = async () =>
    names.length
      ? rows(published(SELECT_COLS_AUTHOR).in("authors.name", names).order("view_count", { ascending: false }).limit(SHOWN))
      : [];

  const [read, subject, author] = await Promise.all([alsoRead(), sameSubject(), sameAuthor()]);
  const groups = [
    { key: "read", label: t("relatedAlsoRead"), found: read },
    { key: "subject", label: t("relatedSubject"), found: subject },
    { key: "author", label: t("relatedAuthor"), found: author },
  ].filter((group) => group.found.length > 0);
  if (groups.length === 0) return null;

  return (
    <section id="related" aria-labelledby="related-heading" className="bkp-section">
      <h2 id="related-heading">{t("relatedBooks")}</h2>
      <RelatedTabs
        label={t("relatedBooks")}
        groups={groups.map(({ key, label, found }) => ({
          key,
          label,
          books: (
            <ul className="bkp-books">
              {found.map((row) => {
                const views: number = row.view_count ?? 0;
                return (
                  <li key={row.id}>
                    <RelatedBook
                      book={toBookCardData(mapRowToBook(row))}
                      views={views > 0 ? t("viewCount", { count: views }) : null}
                    />
                  </li>
                );
              })}
            </ul>
          ),
        }))}
      />
    </section>
  );
}

/** Cover, title (cut after three lines, whole in its tooltip) and views. */
function RelatedBook({ book, views }: { book: BookCardData; views: string | null }) {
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
      <strong>{book.title}</strong>
      {views && <small>{views}</small>}
    </Link>
  );
}
