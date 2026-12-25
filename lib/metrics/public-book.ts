import "server-only";

import { unstable_cache } from "next/cache";
import { resolveBookAccess } from "@/lib/books/audience";
import { bookFileExists, type BookFilePresence } from "@/lib/books/file-presence";
import { createServiceClient } from "@/lib/supabase/server";
import { getContentMetrics } from "./content-metrics";
import { toPublicMetrics, worthRanking } from "./public";

// Cached the way the book page caches its shell (tag "books", one hour). The
// daily table changes once a night. A failed read throws, and is not cached.
const CACHE = { revalidate: 3600, tags: ["books"] };

export type PublicMetricsBook = {
  id: string;
  title: string;
  slug: string;
  coverUrl: string | null;
  author: string | null;
  category: string | null;
  addedAt: string;
  /** For a visitor nobody knows: a members-only book says no. */
  readable: boolean;
};

const nameOf = (related: unknown): string | null => {
  const row = (Array.isArray(related) ? related[0] : related) as { name?: string | null } | null | undefined;
  return row?.name?.trim() || null;
};

/** The book page's own rule: a published book, whoever may open its file. */
export const getPublicMetricsBook = unstable_cache(
  async (slug: string): Promise<PublicMetricsBook | null> => {
    const db = createServiceClient();
    const { data, error } = await db
      .from("books")
      .select("id, title, slug, cover_url, created_at, allow_download, file_access, audience_scope, authors(name), categories(name), book_files(has_file)")
      .eq("slug", slug)
      .eq("is_published", true)
      .maybeSingle();
    if (error) throw new Error(`Public metrics: book failed: ${error.message}`);
    if (!data) return null;

    const author = nameOf(data.authors);
    const hasFile = ((data.book_files ?? []) as BookFilePresence[]).some(bookFileExists);
    const access = resolveBookAccess({
      file_access: data.file_access,
      allow_download: data.allow_download,
      audience_scope: data.audience_scope,
      fileUrl: hasFile ? "present" : null,
    });
    return {
      id: data.id,
      title: data.title,
      slug: data.slug,
      coverUrl: data.cover_url,
      author: author && !/^unknown( author)?$/i.test(author) ? author : null,
      category: nameOf(data.categories),
      addedAt: data.created_at,
      readable: access.canReadOnline,
    };
  },
  ["public-metrics-book-v1"],
  CACHE,
);

/** Small groups are folded before anything is stored, so neither the cache nor
 *  the page ever holds them. */
export const getPublicBookMetrics = unstable_cache(
  async (id: string, since: string, locale: string) =>
    toPublicMetrics(await getContentMetrics("book", id, { since, locale, withHour: false })),
  ["public-book-metrics-v1"],
  CACHE,
);

/** The book's place among the published books of its category, by the lifetime
 *  view counter. Null when the place says nothing. */
export const getBookRank = unstable_cache(
  async (id: string): Promise<{ rank: number; peers: number } | null> => {
    const db = createServiceClient();
    const own = await db.from("books").select("view_count, category_id").eq("id", id).maybeSingle();
    if (own.error) throw new Error(`Public metrics: rank failed: ${own.error.message}`);
    const views = own.data?.view_count ?? 0;
    if (!own.data?.category_id || views === 0) return null;

    const shelf = () =>
      db.from("books").select("id", { count: "exact", head: true }).eq("category_id", own.data!.category_id).eq("is_published", true);
    const [all, above] = await Promise.all([shelf(), shelf().gt("view_count", views)]);
    if (all.error || above.error) throw new Error("Public metrics: rank failed: the shelf could not be counted");
    const rank = (above.count ?? 0) + 1;
    const peers = all.count ?? 0;
    return worthRanking(rank, peers) ? { rank, peers } : null;
  },
  ["public-book-rank-v1"],
  CACHE,
);
