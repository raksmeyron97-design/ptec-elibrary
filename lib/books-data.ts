/* eslint-disable @typescript-eslint/no-explicit-any */
// lib/books-data.ts
//
// Cached, cookie-free data layer for the public books listing.
//
// Everything here uses createPublicClient() (no cookies), so these functions
// can be wrapped in unstable_cache without leaking per-user state. Admin
// mutations call revalidateTag("books") to invalidate all of it at once.

import { unstable_cache } from "next/cache";
import { createPublicClient } from "./supabase/public";
import { mapRowToBook, type Book } from "./books";
import {
  FILE_PRESENCE_COLUMN,
  withFilePresenceFallback,
  type FilePresenceColumn,
} from "./books/file-presence";
import { getDepartments } from "@/app/actions/departments";
import { getLanguages, getFormats, getCategories } from "@/app/actions/filters";
import { PUBLIC_FEATURED_RENDER_LIMIT } from "@/lib/books/featured";
import { pagedScan } from "@/lib/db/paged-scan";
import {
  ADDED_BUCKETS,
  RATING_BUCKETS,
  addedRange,
  parseDeptParam,
  type AddedBucket,
  type FacetRow,
} from "@/lib/books/listing";

export const BOOKS_PAGE_SIZE = 18;

export type BooksListParams = {
  q?: string;
  /** One department name, or several comma-separated (lib/books/listing.ts). */
  dept?: string;
  format?: string;
  language?: string;
  sort?: string;
  /** A "year added" bucket over `published_at` (ADDED_BUCKETS). */
  added?: string;
  /** A minimum average review rating (RATING_BUCKETS). */
  rating?: string;
};

// Cursor for keyset ("load more") pagination. `v` is the value of the active
// sort column on the last row already shown; `offset` is a fallback for sorts
// whose values cannot be safely inlined into a PostgREST or() filter (title).
export type BookCursor = {
  v: string | number | null;
  id: string;
  offset: number;
};

export type BooksSlice = {
  books: (Book & { reviewCount: number })[];
  nextCursor: BookCursor | null;
};

type SortDef = { column: string; ascending: boolean; keyset: boolean };

// title_asc uses offset pagination: titles are arbitrary user text and cannot
// be safely embedded in a PostgREST or() expression (commas, parens, quotes).
//
// `rating` sorts by `avg_rating` — the mean of real reviews, the number the
// card shows. It used to sort by `books.rating`, a column that defaults to
// 5.0 and that mapRowToBook() deliberately ignores, so "highest rated" was
// an order by a constant. A book with no reviews has a null average and sorts
// last, which the keyset predicate already expects.
//
// `newest`/`oldest` order by UPLOAD time (`created_at`), not `published_at`.
// For books `published_at` is the bibliographic publication date (0086), a
// bare `date` usually holding only a year — so a book uploaded today but
// printed in 2015 sank behind everything printed since, and the hundreds of
// books sharing one `YYYY-01-01` were ordered by their random uuid. Readers
// pressing "Newest" are asking what the library just added.
// (is_published, created_at DESC) is already indexed.
const SORT_MAP: Record<string, SortDef> = {
  newest: { column: "created_at", ascending: false, keyset: true },
  oldest: { column: "created_at", ascending: true, keyset: true },
  views: { column: "view_count", ascending: false, keyset: true },
  downloads: { column: "download_count", ascending: false, keyset: true },
  rating: { column: "avg_rating", ascending: false, keyset: true },
  title_asc: { column: "title", ascending: true, keyset: false },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// created_at is a timestamp; only allow ISO-ish characters when the
// value is inlined into an or() filter.
const DATEISH_RE = /^[0-9T:.\-+Z ]+$/;

// The listing runs on the ANON client, so it asks whether a PDF exists
// (`has_file`, 0176) rather than where it is. `file_url` is only the
// fallback for a database that has not applied 0176 yet — see
// withFilePresenceFallback() in lib/books/file-presence.ts.
function listingSelect(
  deptFilter: boolean,
  fileColumn: FilePresenceColumn = FILE_PRESENCE_COLUMN,
): string {
  return `id, title, slug, description, cover_color, cover_url, language,
    published_at, created_at, department, pages, isbn, rating, download_count,
    view_count, tags, review_count, avg_rating,
    authors(name), categories(name),
    ${deptFilter ? "departments!inner(name)" : "departments(name)"},
    book_files(format, ${fileColumn}, file_size_kb)`;
}

function sanitizeQuery(rawQ: string | undefined): string | undefined {
  const trimmed = rawQ?.trim();
  if (!trimmed) return undefined;
  // Strip ILIKE wildcards and or()-syntax characters so user input can't
  // alter the %q% wrapping or the filter expression.
  return trimmed.replace(/[(),.\\%_]/g, " ").replace(/\s+/g, " ").trim() || undefined;
}

function resolveSort(sort: string | undefined): { key: string; def: SortDef } {
  const key = sort && SORT_MAP[sort] ? sort : "newest";
  return { key, def: SORT_MAP[key] };
}

/**
 * Builds the filtered listing query (without range/cursor).
 * Shared by the cached first-page fetch and the load-more Server Action.
 * Returns the builder wrapped in an object: PostgREST builders are thenables,
 * and returning one bare from an async function would await (execute) it.
 */
async function buildListingQuery(
  supabase: ReturnType<typeof createPublicClient>,
  params: BooksListParams,
  opts: { count?: "exact"; fileColumn?: FilePresenceColumn } = {}
) {
  const q = sanitizeQuery(params.q);
  const dept = params.dept?.trim();
  // Several departments are OR'ed. The raw string rides along as one more
  // candidate so a department whose own name contains a comma still matches
  // a link that names only it.
  const depts = dept ? [...new Set([...parseDeptParam(dept), ...(dept.includes(",") ? [dept] : [])])] : [];
  const language = params.language?.trim();
  const added = (ADDED_BUCKETS as readonly string[]).includes(params.added ?? "")
    ? (params.added as AddedBucket)
    : undefined;
  const rating = (RATING_BUCKETS as readonly string[]).includes(params.rating ?? "")
    ? Number(params.rating)
    : undefined;
  const format = params.format?.trim();
  const { def } = resolveSort(params.sort);

  let query = supabase
    .from("books_with_stats")
    .select(listingSelect(depts.length > 0, opts.fileColumn), opts.count ? { count: opts.count } : undefined)
    .eq("is_published", true)
    // nullsFirst:false keeps rows with a null sort value at the end for both
    // directions, which the keyset predicate below relies on.
    .order(def.column, { ascending: def.ascending, nullsFirst: false })
    .order("id", { ascending: false });

  if (q) {
    // FTS with 'english' config fails for Khmer (no tokenizer). Use ILIKE —
    // backed by pg_trgm GIN indexes on title + description (migration 0007).
    // Also search department and category names so clicking "ស្រាវជ្រាវ" finds results.
    const [deptRes, catRes] = await Promise.all([
      supabase.from("departments").select("id").ilike("name", `%${q}%`),
      supabase.from("categories").select("id").ilike("name", `%${q}%`),
    ]);
    const deptIds = (deptRes.data ?? []).map((d: { id: string }) => d.id);
    const catIds = (catRes.data ?? []).map((c: { id: string }) => c.id);

    const orParts = [
      `title.ilike.%${q}%`,
      `description.ilike.%${q}%`,
      ...(deptIds.length ? [`department_id.in.(${deptIds.join(",")})`] : []),
      ...(catIds.length ? [`category_id.in.(${catIds.join(",")})`] : []),
    ];
    query = query.or(orParts.join(","));
  }
  if (depts.length === 1) query = query.eq("departments.name", depts[0]);
  else if (depts.length > 1) query = query.in("departments.name", depts);
  if (language) query = query.eq("language", language);
  if (added) {
    // The same bounds the facet counts use (lib/books/listing.ts), so a
    // bucket's count and its result list cannot disagree.
    const { from, before } = addedRange(added, new Date());
    if (from) query = query.gte("published_at", from);
    if (before) query = query.lt("published_at", before);
  }
  if (rating !== undefined) query = query.gte("avg_rating", rating);
  if (format) {
    const { data: bf } = await supabase
      .from("book_files")
      .select("book_id")
      .eq("format", format);
    const formatBookIds = bf?.map((f) => f.book_id) ?? [];
    if (formatBookIds.length > 0) {
      query = query.in("id", formatBookIds);
    } else {
      query = query.in("id", ["00000000-0000-0000-0000-000000000000"]);
    }
  }

  return { query };
}

function buildCursor(
  rawRows: any[],
  sortColumn: string,
  offsetSoFar: number,
  pageSize: number = BOOKS_PAGE_SIZE
): BookCursor | null {
  if (rawRows.length < pageSize) return null; // last page
  const last = rawRows[rawRows.length - 1];
  return {
    v: last?.[sortColumn] ?? null,
    id: last?.id ?? "",
    offset: offsetSoFar + rawRows.length,
  };
}

/**
 * First page (or ?page=N deep link) — offset-based, with an estimated total.
 * Cached per params+page combination under the "books" tag.
 */
export const getBooksPage = unstable_cache(
  async (
    params: BooksListParams,
    page: number,
    pageSize: number = BOOKS_PAGE_SIZE
  ): Promise<BooksSlice & { total: number; page: number }> => {
    const supabase = createPublicClient();
    const safePage = Math.max(1, Number(page) || 1);
    const size = pageSize > 0 ? pageSize : BOOKS_PAGE_SIZE;
    const from = (safePage - 1) * size;
    const to = from + size - 1;
    const { def } = resolveSort(params.sort);

    // EXACT count, not "estimated": the planner estimate tracks table
    // statistics, not data, and made the visible total flap (113 vs 116)
    // while nothing changed. At this catalog's scale an exact count is a
    // trivial index scan, and the result is cached under the "books" tag.
    const { data, error, count } = await withFilePresenceFallback(async (fileColumn) => {
      const { query } = await buildListingQuery(supabase, params, { count: "exact", fileColumn });
      return query.range(from, to);
    });

    if (error) {
      // PGRST103 = page offset beyond dataset size; not a real error
      if ((error as any).code !== "PGRST103") {
        console.error("Supabase error:", error.message);
      }
      return { books: [], total: 0, page: safePage, nextCursor: null };
    }

    const rows = data ?? [];
    return {
      books: rows.map(mapRowToBook),
      total: count ?? 0,
      page: safePage,
      nextCursor: buildCursor(rows, def.column, from, size),
    };
  },
  ["books-page"],
  { revalidate: 300, tags: ["books"] }
);

/**
 * Next slice after `cursor` — keyset pagination where the sort column allows
 * it (O(page size) regardless of depth), offset fallback otherwise.
 * Called from the load-more Server Action; uncached (each slice is distinct).
 */
export async function getBooksAfter(
  params: BooksListParams,
  cursor: BookCursor,
  limit: number = BOOKS_PAGE_SIZE
): Promise<BooksSlice> {
  const size = Math.max(1, Math.min(Math.floor(limit) || BOOKS_PAGE_SIZE, 96));
  const supabase = createPublicClient();
  const { def } = resolveSort(params.sort);

  const idOk = UUID_RE.test(cursor.id);
  const v = cursor.v;
  const vOk =
    typeof v === "number"
      ? Number.isFinite(v)
      : typeof v === "string"
        ? DATEISH_RE.test(v)
        : v === null;

  const { data, error } = await withFilePresenceFallback(async (fileColumn) => {
    let { query } = await buildListingQuery(supabase, params, { fileColumn });

    if (def.keyset && idOk && vOk) {
      if (v === null) {
        // Already inside the null tail: walk it by id.
        query = query.is(def.column, null).lt("id", cursor.id);
      } else {
        const cmp = def.ascending ? "gt" : "lt";
        // (col, id) after the cursor row, plus the null tail (nulls sort last).
        query = query.or(
          [
            `${def.column}.${cmp}.${v}`,
            `and(${def.column}.eq.${v},id.lt.${cursor.id})`,
            `${def.column}.is.null`,
          ].join(",")
        );
      }
      query = query.limit(size);
    } else {
      // title sort (or malformed cursor): fall back to offset.
      const from = Math.max(0, cursor.offset);
      query = query.range(from, from + size - 1);
    }

    return query;
  });
  if (error) {
    if ((error as any).code !== "PGRST103") {
      console.error("Supabase error:", error.message);
    }
    return { books: [], nextCursor: null };
  }

  const rows = data ?? [];
  return {
    books: rows.map(mapRowToBook),
    nextCursor: buildCursor(rows, def.column, cursor.offset, size),
  };
}

/**
 * Every published book, reduced to the four facts the listing's filter counts
 * need (lib/books/listing.ts → computeFacets). One read of a few thousand
 * narrow rows, cached under the "books" tag, so a count costs no query.
 *
 * Read through pagedScan(): PostgREST clips every response at 1,000 rows, and
 * a facet built from the first thousand would understate every count.
 * `null` — never an empty list — when the read fails or is cut short, so the
 * page hides its counts rather than printing zeros it cannot stand behind.
 */
export const getBookFacetRows = unstable_cache(
  async (): Promise<FacetRow[] | null> => {
    const supabase = createPublicClient();
    const { data, error, truncated } = await pagedScan<{
      language: string | null;
      published_at: string | null;
      avg_rating: number | string | null;
      departments: { name: string | null } | null;
    }>(
      (from, to) =>
        supabase
          .from("books_with_stats")
          .select("id, language, published_at, avg_rating, departments(name)")
          .eq("is_published", true)
          .order("id", { ascending: true })
          .range(from, to),
      20_000,
    );
    if (error || truncated) {
      // Thrown, not returned: unstable_cache would otherwise keep the failure
      // for five minutes. The caller catches it and shows no counts.
      throw new Error(`[books-data] facet rows: ${error?.message ?? "truncated"}`);
    }
    return data.map((r) => ({
      department: r.departments?.name ?? null,
      language: r.language ?? null,
      publishedAt: r.published_at ?? null,
      avgRating: r.avg_rating == null ? null : Number(r.avg_rating),
    }));
  },
  ["books-facet-rows"],
  { revalidate: 300, tags: ["books"] }
);

/** {@link getBookFacetRows}, or `null` when it could not be read. */
export async function getBookFacetRowsSafe(): Promise<FacetRow[] | null> {
  try {
    return await getBookFacetRows();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * The "Featured by PTEC Library" shelf, in the order a librarian set on
 * /admin/books/featured (migration 0149).
 *
 * Three rules this query encodes, each of which was a way to get it wrong:
 *
 *  - Order comes from `featured_position` and nothing else. No client sort, no
 *    recency fallback — a curated order that quietly re-sorts itself is not a
 *    curated order.
 *  - `is_published` is still required. Unfeaturing and unpublishing are
 *    different acts, but a book that stops being public must leave the public
 *    shelf immediately, without waiting for anyone to curate it off.
 *  - A pre-0149 database answers with an empty shelf, not an error. The
 *    section simply does not render, and the rest of /books is untouched.
 *
 * Cached under the same "books" tag the listing uses, which every curation
 * mutation already busts through `revalidateBook()`.
 */
export const getFeaturedBooks = unstable_cache(
  async (): Promise<(Book & { reviewCount: number })[]> => {
    const supabase = createPublicClient();
    // The has_file fallback runs FIRST, so its 42703 is never mistaken for
    // the pre-0149 one handled below.
    const { data, error } = await withFilePresenceFallback((fileColumn) =>
      supabase
        .from("books_with_stats")
        .select(listingSelect(false, fileColumn))
        .eq("is_published", true)
        .not("featured_at", "is", null)
        .order("featured_position", { ascending: true })
        .limit(PUBLIC_FEATURED_RENDER_LIMIT),
    );

    if (error) {
      // 42703 = the curation columns are not in this database yet.
      if ((error as any).code !== "42703") {
        console.error("[books-data] featured shelf:", error.message);
      }
      return [];
    }
    return (data ?? []).map(mapRowToBook);
  },
  ["books-featured"],
  { revalidate: 300, tags: ["books"] }
);

// ── Cached filter lists ───────────────────────────────────────────────────
// These change only when an admin edits books, so cache them under the same
// "books" tag with a long TTL.

export const getDepartmentsCached = unstable_cache(
  () => getDepartments(),
  ["books-departments"],
  { revalidate: 3600, tags: ["books"] }
);

export const getLanguagesCached = unstable_cache(
  () => getLanguages(),
  ["books-languages"],
  { revalidate: 3600, tags: ["books"] }
);

export const getFormatsCached = unstable_cache(
  () => getFormats(),
  ["books-formats"],
  { revalidate: 3600, tags: ["books"] }
);

export const getCategoriesCached = unstable_cache(
  () => getCategories(),
  ["books-categories"],
  { revalidate: 3600, tags: ["books"] }
);
