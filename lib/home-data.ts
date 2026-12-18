// lib/home-data.ts
// Cached data fetchers for the public homepage sections.
//
// All of this data is public (is_published = true only) and identical for
// every visitor, so it is fetched with the service client (no cookie access —
// cookie reads would opt the whole route out of caching) and memoised with
// unstable_cache for 5 minutes, same pattern as lib/collection-stats.ts.
//
// Per-user data (auth state, ContinueReading) must NOT move here.
import { unstable_cache } from "next/cache";
import { createServiceClient } from "@/lib/supabase/server";
import { pagedScan } from "@/lib/db/paged-scan";
import { mapRowToBook, BOOK_SELECT, type Book } from "@/lib/books";
import {
  academicTextToPlainText,
  normalizePublicationReferences,
} from "@/lib/publications/citations";
import type { PublicationReference } from "@/lib/publications";

const REVALIDATE = 300; // seconds

/** Ceiling on how far the department-count sweep will PAGE. See DIRECTORY_SCAN_CAP
 *  in lib/authors/directory.ts for why a `.limit()` is not this. */
const DEPARTMENT_SCAN_CAP = 100_000;

// ── Trending books (hero stack + featured + browse tabs) ──────────────────
export const getTrendingBooksCached = unstable_cache(
  async (): Promise<Book[]> => {
    const db = createServiceClient();
    const { data, error } = await db
      .from("books")
      .select(BOOK_SELECT)
      .eq("is_published", true)
      .order("download_count", { ascending: false })
      .limit(12);
    if (error) {
      console.error("[home-data] trending books:", error.message);
      return [];
    }
    return (data ?? []).map(mapRowToBook);
  },
  ["home-trending-books"],
  { revalidate: REVALIDATE, tags: ["home-books"] }
);

// ── Trending search terms (top categories by activity) ────────────────────
export const getTrendingTermsCached = unstable_cache(
  async (): Promise<string[]> => {
    const db = createServiceClient();
    // Bounded candidate pool: the top-400 most-downloaded books decide the
    // ranking — the previous unbounded select grew with the whole library.
    const { data, error } = await db
      .from("books")
      .select("view_count, download_count, categories!inner(name)")
      .eq("is_published", true)
      .not("category_id", "is", null)
      .order("download_count", { ascending: false, nullsFirst: false })
      .limit(400);

    if (error || !data?.length) {
      if (error) console.error("[home-data] trending terms:", error.message);
      return ["Pedagogy", "Mathematics", "Khmer Literature", "Science", "English"];
    }

    const scoreMap = new Map<string, number>();
    for (const row of data) {
      const cat = row.categories as unknown as { name: string } | null;
      if (!cat?.name) continue;
      const score = (row.view_count ?? 0) + (row.download_count ?? 0) * 3;
      scoreMap.set(cat.name, (scoreMap.get(cat.name) ?? 0) + score);
    }

    return [...scoreMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name]) => name);
  },
  ["home-trending-terms"],
  { revalidate: REVALIDATE, tags: ["home-books"] }
);

// ── Department tiles with counts (CategoryGrid) ────────────────────────────
export const getDepartmentCountsCached = unstable_cache(
  async (): Promise<{ name: string; count: number }[]> => {
    const db = createServiceClient();
    // Paged, and ordered on the primary key so the pages tile the table exactly
    // once. One request cannot return more than 1000 rows whatever it asks for,
    // and this is a COUNT over every published book: the homepage tiles read
    // "Science 256 items" against 749 books and "Mathematics 142" against 369
    // (SEO corpus audit, 2026-09-23, F-A1).
    const { data, error, truncated } = await pagedScan<{
      departments: { name: string } | null;
    }>(
      (from, to) =>
        db
          .from("books")
          .select("id, departments!inner(name)")
          .eq("is_published", true)
          .order("id", { ascending: true })
          .range(from, to),
      DEPARTMENT_SCAN_CAP,
    );
    if (error || truncated) {
      // An INCOMPLETE scan is refused for the same reason a failed one is: the
      // tile publishes a number, and a number that is quietly a fraction of the
      // truth is worse than a section that does not render.
      console.error(
        "[home-data] department counts:",
        error?.message ?? `scan hit the ${DEPARTMENT_SCAN_CAP}-row ceiling`,
      );
      return [];
    }
    const counts = new Map<string, number>();
    for (const row of data) {
      const name = (row.departments as unknown as { name: string } | null)?.name;
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);
  },
  ["home-department-counts"],
  { revalidate: REVALIDATE, tags: ["home-books"] }
);

// ── Recently added + department shelves (BrowseBooksSection) ───────────────
export const getRecentlyAddedCached = unstable_cache(
  async (): Promise<Book[]> => {
    const db = createServiceClient();
    const { data, error } = await db
      .from("books")
      .select(BOOK_SELECT)
      .eq("is_published", true)
      // "Recently added" = when the book joined the library (created_at), not
      // its publication year — published_at is NULL for undated imports.
      .order("created_at", { ascending: false })
      .limit(12);
    if (error) {
      console.error("[home-data] recently added:", error.message);
      return [];
    }
    return (data ?? []).map(mapRowToBook);
  },
  ["home-recently-added"],
  { revalidate: REVALIDATE, tags: ["home-books"] }
);

export const getDeptBooksCached = unstable_cache(
  async (): Promise<{ depts: string[]; deptBooks: Record<string, Book[]> }> => {
    const db = createServiceClient();
    const { data, error } = await db
      .from("books")
      .select(BOOK_SELECT)
      .eq("is_published", true)
      .order("download_count", { ascending: false })
      .limit(60);
    if (error) {
      console.error("[home-data] dept books:", error.message);
      return { depts: [], deptBooks: {} };
    }
    const books = (data ?? []).map(mapRowToBook);
    const deptMap = new Map<string, Book[]>();
    for (const book of books) {
      const dept = book.department;
      if (dept && dept !== "General") {
        if (!deptMap.has(dept)) deptMap.set(dept, []);
        const arr = deptMap.get(dept)!;
        if (arr.length < 12) arr.push(book);
      }
    }
    return {
      depts: [...deptMap.keys()].slice(0, 6),
      deptBooks: Object.fromEntries(deptMap.entries()),
    };
  },
  ["home-dept-books"],
  { revalidate: REVALIDATE, tags: ["home-books"] }
);

// ── Trending theses (TrendingResearch) ─────────────────────────────────────
export type TrendingThesisRow = {
  id: string;
  slug: string | null;
  title: string;
  author_names: string | null;
  cohort: string | null;
  view_count: number | null;
  download_count: number | null;
  score: number;
};

export const getTrendingThesesCached = unstable_cache(
  async (): Promise<TrendingThesisRow[]> => {
    const db = createServiceClient();
    const { data, error } = await db
      .from("research_reports")
      .select("id, slug, title, author_names, cohort, view_count, download_count")
      .eq("is_published", true)
      .order("view_count", { ascending: false, nullsFirst: false })
      .limit(30);
    if (error) {
      console.error("[home-data] trending theses:", error.message);
      return [];
    }
    return (data ?? [])
      .map((r) => ({
        ...r,
        score: (r.view_count ?? 0) + (r.download_count ?? 0) * 3,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  },
  ["home-trending-theses"],
  { revalidate: REVALIDATE, tags: ["home-theses"] }
);

// ── Featured publications rail ──────────────────────────────────────────────

// The homepage card clamps the abstract to 3 lines *visually* (line-clamp),
// but CSS clamping still ships the full text in the HTML — a real abstract
// measured 7.6 KB on the homepage. Truncate server-side so the homepage only
// ever promotes the publication; the full abstract lives on the detail page.
// 240 chars ≈ 3 lines at the card's measure. Latin text cuts at a word
// boundary; Khmer has no spaces, so a plain slice is correct there.
const EXCERPT_CHARS = 240;

function toExcerpt(text: string | null): string | null {
  if (!text) return text;
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= EXCERPT_CHARS) return clean;
  const slice = clean.slice(0, EXCERPT_CHARS);
  const lastSpace = slice.lastIndexOf(" ");
  return `${lastSpace > EXCERPT_CHARS - 40 ? slice.slice(0, lastSpace) : slice}…`;
}

export type FeaturedPubRow = {
  id: string;
  slug: string | null;
  title: string;
  title_km: string | null;
  article_type: string;
  journal_name: string | null;
  doi: string | null;
  publication_date: string | null;
  abstract: string | null;
  abstract_km: string | null;
  references: PublicationReference[];
  author_names: string | null;
};

export const getFeaturedPublicationsCached = unstable_cache(
  async (): Promise<FeaturedPubRow[]> => {
    const db = createServiceClient();
    const { data, error } = await db
      .from("publications_with_stats")
      .select(
        "id, slug, title, title_km, article_type, journal_name, doi, publication_date, abstract, abstract_km, references, author_names"
      )
      .eq("is_published", true)
      .order("publication_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(4);
    if (error) {
      // Publications table may not exist yet on older deployments — hide the
      // section rather than break the homepage.
      console.error("[home-data] featured publications:", error.message);
      return [];
    }
    return ((data ?? []) as FeaturedPubRow[]).map((pub) => {
      const references = normalizePublicationReferences(pub.references);
      return {
        ...pub,
        references,
        abstract: toExcerpt(academicTextToPlainText(pub.abstract, references) || null),
        abstract_km: toExcerpt(academicTextToPlainText(pub.abstract_km, references) || null),
      };
    });
  },
  ["home-featured-publications"],
  { revalidate: REVALIDATE, tags: ["home-publications"] }
);

// ── Editor's-pick candidates (This Week) ───────────────────────────────────
// Ranked by view_count so the pick differs from the hero stack (which ranks by
// download_count). The consuming component excludes any slug already shown in
// the hero, so the same title never appears twice above the fold.
export const getMostViewedBooksCached = unstable_cache(
  async (): Promise<Book[]> => {
    const db = createServiceClient();
    const { data, error } = await db
      .from("books")
      .select(BOOK_SELECT)
      .eq("is_published", true)
      .order("view_count", { ascending: false, nullsFirst: false })
      .limit(8);
    if (error) {
      console.error("[home-data] most viewed:", error.message);
      return [];
    }
    return (data ?? []).map(mapRowToBook);
  },
  ["home-most-viewed"],
  { revalidate: REVALIDATE, tags: ["home-books"] }
);

// ── Latest posts (the homepage News & Events band) ──────────────────────────
//
// Six rows: the homepage News section (<NewsSection>) shows a featured post,
// two more with photos and the rest as a list. `status` is the source of truth for posts (migration 0073;
// a BEFORE trigger keeps the older `is_published` flag in lock-step) — never
// filter this on `is_published`, which is the mirror rather than the source.
//
// This is now the ONLY posts fetcher on the homepage. It used to have a
// single-row sibling (getLatestPostCached) feeding the "This week at PTEC"
// band; that band was replaced by <GrowTheCollection> and the sibling went
// with it, which also removes the risk of the two disagreeing about which
// posts are live.
const LATEST_POSTS = 6;

export type LatestPostCardRow = {
  id: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string | null;
  coverUrl: string | null;
  author: string;
  createdAt: string | null;
  views: number;
};

/** Shape PostgREST returns for the embedded profile — an object for a
 *  to-one relationship, but typed loosely because the generated types are not
 *  wired up for embeds here. */
type PostAuthorEmbed = { full_name: string | null; email: string | null } | null;

// The `!author_id` hint is REQUIRED, not decorative. profiles is reachable
// from posts by more than one path (the author FK, plus the like/save junction
// tables), so an unhinted `author:profiles(...)` embed makes PostgREST fail
// with "more than one relationship was found" and this fetcher returns []. The
// band then renders nothing, silently. Every other author embed in the repo
// (lib/posts-data.ts, lib/admin/posts.ts, the post detail page) carries the
// same hint.
export const getLatestPostsCached = unstable_cache(
  async (): Promise<LatestPostCardRow[]> => {
    const db = createServiceClient();
    const { data, error } = await db
      .from("posts")
      .select(
        `id, title, slug, category, excerpt, cover_url, created_at, published_at, views,
         author:profiles!author_id(full_name, email)`
      )
      .eq("status", "published")
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(LATEST_POSTS);

    if (error) {
      // Degrade quietly: the band hides itself rather
      // than taking the homepage down with it.
      console.error("[home-data] latest posts:", error.message);
      return [];
    }

    return (data ?? []).map((row) => {
      const r = row as unknown as {
        id: string;
        title: string;
        slug: string;
        category: string | null;
        excerpt: string | null;
        cover_url: string | null;
        created_at: string | null;
        published_at: string | null;
        views: number | null;
        author: PostAuthorEmbed | PostAuthorEmbed[];
      };
      const author = Array.isArray(r.author) ? r.author[0] : r.author;
      return {
        id: r.id,
        title: r.title,
        slug: r.slug,
        category: r.category ?? "Other",
        excerpt: r.excerpt,
        coverUrl: r.cover_url,
        author: author?.full_name ?? author?.email ?? "PTEC Library",
        // The card shows a date; published_at is the one the reader means.
        createdAt: r.published_at ?? r.created_at,
        views: r.views ?? 0,
      };
    });
  },
  // The row count is in the key: an entry cached under the old count is a
  // different answer, not a stale one.
  ["home-latest-posts", String(LATEST_POSTS)],
  { revalidate: REVALIDATE, tags: ["home-posts"] }
);

// ── Recent additions across every digital type ──────────────────────────────
//
// "What has the library added lately", answered across books, theses AND
// publications rather than books alone (getRecentlyAddedCached, above, is
// books-only and feeds the book rails).
//
// Three queries, not one. PostgREST cannot UNION across tables, and these
// three have genuinely different shapes — so each is fetched at the target
// size, merged, and re-sorted in JS. Taking `limit` from each is what makes
// the merged top-N correct: a smaller per-table limit could miss a recent item
// that lost its own table's cut but would have won the combined one.
//
// Ordering is by created_at — when the item JOINED the library — never
// published_at, which is the work's own publication date and is NULL for
// undated imports. Same rule as getRecentlyAddedCached.

export type RecentItemType = "book" | "thesis" | "publication";

export type RecentItem = {
  id: string;
  title: string;
  author: string | null;
  type: RecentItemType;
  coverUrl: string | null;
  addedAt: string;
  slug: string;
};

/**
 * The strip's result, with failure kept SEPARATE from emptiness.
 *
 * Returning a bare RecentItem[] made those two states identical: a library
 * with nothing in it and a library whose query was broken both produced [],
 * and <NewArrivals> hid itself either way. That is exactly how the
 * publications slice stayed dead in production — it selected a column that
 * only exists on the publications_with_stats VIEW, PostgREST rejected the
 * whole query, the error was logged and swallowed, and the section simply
 * showed one fewer type forever.
 *
 * `failed` names the sources whose query ERRORED. An empty `failed` with an
 * empty `items` means the library genuinely has nothing yet; a non-empty
 * `failed` means someone should look at the logs. Callers may still render
 * whatever succeeded — partial degradation is the intended behaviour — but
 * they can no longer do so without the failure being representable.
 */
export type RecentAdditions = {
  items: RecentItem[];
  failed: RecentItemType[];
};

/** Rows missing a slug can't be linked to, so they never reach the UI. */
type RawRecent = {
  id: string;
  title: string | null;
  slug: string | null;
  cover_url?: string | null;
  author_names?: string | null;
  created_at: string | null;
};

function toRecentItems(rows: RawRecent[] | null, type: RecentItemType): RecentItem[] {
  return (rows ?? [])
    .filter((r): r is RawRecent & { slug: string; title: string; created_at: string } =>
      Boolean(r.slug && r.title && r.created_at))
    .map((r) => ({
      id: r.id,
      title: r.title,
      author: r.author_names?.trim() || null,
      type,
      coverUrl: r.cover_url ?? null,
      addedAt: r.created_at,
      slug: r.slug,
    }));
}

export const getRecentAdditions = unstable_cache(
  async (limit = 4): Promise<RecentAdditions> => {
    const db = createServiceClient();

    // Each query is independently fault-tolerant: publications did not exist on
    // older deployments, so one missing table must degrade the strip, not empty
    // it. Promise.all over settled shapes keeps that per-source.
    const [books, theses, publications] = await Promise.all([
      db.from("books")
        .select("id, title, slug, cover_url, created_at, authors(name)")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(limit),
      db.from("research_reports")
        .select("id, title, slug, cover_url, author_names, created_at")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(limit),
      // publications_with_stats, NOT publications. `author_names` is not a
      // column on the base table at all — it is the aggregated byline the view
      // computes over publication_authorships/publication_authors (migration
      // 0114). Selecting it from the table made PostgREST reject the whole
      // query with "column publications.author_names does not exist", which is
      // why this slice returned nothing in production. cover_url is selected
      // here too, so publications get a real cover like books and theses
      // instead of always falling back to the placeholder.
      db.from("publications_with_stats")
        .select("id, title, slug, cover_url, author_names, created_at")
        .eq("is_published", true)
        .order("created_at", { ascending: false })
        .limit(limit),
    ]);

    // Collect failures instead of only logging them, so the caller can tell a
    // broken source from an empty one.
    const failed: RecentItemType[] = [];
    for (const [name, type, res] of [
      ["books", "book", books],
      ["theses", "thesis", theses],
      ["publications", "publication", publications],
    ] as const) {
      if (res.error) {
        console.error(`[home-data] recent additions (${name}):`, res.error.message);
        failed.push(type);
      }
    }

    // books embeds authors(name); flatten it to the shared author_names shape.
    // PostgREST returns an embedded to-one relation as an object on some
    // deployments and a single-element array on others, so handle both.
    type BookRow = RawRecent & { authors?: { name: string | null } | { name: string | null }[] | null };
    const bookRows: RawRecent[] = ((books.data ?? []) as BookRow[]).map((r) => ({
      ...r,
      author_names: (Array.isArray(r.authors) ? r.authors[0]?.name : r.authors?.name) ?? null,
    }));

    const items = [
      ...toRecentItems(bookRows, "book"),
      ...toRecentItems(theses.data as RawRecent[] | null, "thesis"),
      ...toRecentItems(publications.data as RawRecent[] | null, "publication"),
    ]
      .sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt))
      .slice(0, limit);

    return { items, failed };
  },
  ["home-recent-additions"],
  { revalidate: REVALIDATE, tags: ["home-books", "home-theses", "home-publications"] }
);

// ── Contribution counter (GrowTheCollection) ──────────────────────────────
// How many reader submissions the librarians have actually taken in. This is
// social proof with a job: an invitation to contribute is far more persuasive
// once it can show that earlier contributions were acted on.
//
// NOT a resource count — it tallies `book_requests` rows, not library items —
// so it is deliberately outside lib/collection-stats.ts. The section renders
// the figure only when it is above zero, so a library that has not yet
// fulfilled anything simply omits the line rather than advertising a 0.
export const getContributionCountCached = unstable_cache(
  async (): Promise<number> => {
    const db = createServiceClient();
    const { count, error } = await db
      .from("book_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "added");
    if (error) {
      console.error("[home-data] contribution count:", error.message);
      return 0;
    }
    return count ?? 0;
  },
  ["home-contribution-count"],
  { revalidate: REVALIDATE, tags: ["home-contributions"] }
);

// ── Registered members (the hero's stats panel) ──────────────────────────────
// Accounts on this site (`profiles`), all roles. NOT a resource count, so it
// sits beside the contribution counter rather than in lib/collection-stats.ts.
// A failed read is `null`, never 0: lib/home/hero-stats.ts drops the figure
// for an unknown, where a 0 would be published as a fact about the library.
export const getMemberCountCached = unstable_cache(
  async (): Promise<number | null> => {
    const db = createServiceClient();
    const { count, error } = await db
      .from("profiles")
      .select("id", { count: "exact", head: true });
    if (error) {
      console.error("[home-data] member count:", error.message);
      return null;
    }
    return count ?? null;
  },
  ["home-member-count"],
  { revalidate: 3600, tags: ["home-members"] }
);
