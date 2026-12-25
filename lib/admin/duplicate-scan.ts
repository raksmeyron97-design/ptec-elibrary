import "server-only";

import { pagedScan } from "@/lib/db/paged-scan";
import { createServiceClient } from "@/lib/supabase/server";
import type { DuplicateBook } from "@/lib/admin/duplicates";

// What the duplicate review reads: every published book, and the groups a
// librarian has already dismissed. Used by the page and by its tab's count.

// Ceiling on how far the scan will page. Not a per-request limit — PostgREST
// ignores those above db-max-rows; see lib/db/paged-scan.ts.
const DETECTION_SCAN_CAP = 20_000;

type BookRow = {
  id: string;
  slug: string;
  title: string;
  isbn: string | null;
  published_at: string | null;
  created_at: string | null;
  pages: number | null;
  cover_url: string | null;
  is_published: boolean;
  authors: { name: string | null } | null;
  book_files: { file_size_kb: number | null; content_hash: string | null }[] | null;
};

/**
 * One SCAN, one pass.
 *
 * Detection is a whole-collection problem — a duplicate is only visible when
 * both records are in the same set — so the candidate pool is every PUBLISHED
 * book, joined to its author and its first file row. Union-find grouping is
 * near-linear in the pool size and runs on the server; only the current page
 * of groups is ever serialized to the browser.
 *
 * It PAGES, and that is the whole point. PostgREST clips every response at
 * db-max-rows (1000 here) whatever the request asks for, silently and with no
 * error — so a one-shot select handed this detector the OLDEST 1000 books of a
 * 1,956-book library and the newest 956 were invisible to it. Measured against
 * production on 2026-09-22: 10 groups found, 73 groups actually present, and
 * every one of the 63 missing groups sat in the bulk import that arrived after
 * the cut. A queue that reports "No duplicates found" over a library holding
 * them is worse than no queue.
 *
 * `.order("id")` is load-bearing, not tidiness: Postgres guarantees no row
 * order without a stable sort, so pages may hand the same row to two pages or
 * to neither. It is not the DISPLAY order — groups are ranked by confidence and
 * each group's books by created_at, both after the scan.
 *
 * Scale note: this is comfortable for a collection in the low thousands. Past
 * roughly 10k published books the fetch, not the grouping, becomes the cost,
 * and the answer is database-assisted candidate generation (bucket by ISBN /
 * content hash / normalized title in SQL, then score the candidates with the
 * same pure module) — NOT reimplementing the scoring rules as a query.
 */
export async function loadDuplicateBooks(): Promise<{
  books: DuplicateBook[];
  covers: Map<string, string | null>;
  /** True when a page of the scan failed: the pool below is PARTIAL, so an
   *  empty queue means "we could not look", never "the library is clean". */
  incomplete: boolean;
}> {
  const supabase = createServiceClient();
  const { data, error } = await pagedScan<BookRow>(
    (from, to) =>
      supabase
        .from("books")
        .select(
          "id, slug, title, isbn, published_at, created_at, pages, cover_url, is_published, authors(name), book_files(file_size_kb, content_hash)",
        )
        .eq("is_published", true)
        .order("id", { ascending: true })
        .range(from, to),
    DETECTION_SCAN_CAP,
  );

  const rows = data;
  // Covers are presentation only and deliberately kept out of DuplicateBook —
  // nothing the detector sees should be addable for the sake of a thumbnail.
  const covers = new Map<string, string | null>(rows.map((row) => [row.id, row.cover_url]));

  const books = rows.map((row) => {
    const file = row.book_files?.[0] ?? null;
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      isbn: row.isbn,
      year: row.published_at ? new Date(row.published_at).getFullYear() : null,
      author: row.authors?.name ?? null,
      pages: row.pages,
      fileSizeKb: file?.file_size_kb ?? null,
      contentHash: file?.content_hash ?? null,
      createdAt: row.created_at,
    } satisfies DuplicateBook;
  });

  return { books, covers, incomplete: Boolean(error) };
}

type DismissalRow = {
  fingerprint: string;
  book_ids: string[] | null;
  note: string | null;
  dismissed_at: string;
  dismissed_by: string | null;
};

/**
 * PostgREST's two ways of saying "that table is not there": the schema-cache
 * miss and the raw Postgres undefined_table. Either means migration 0153 has
 * not reached this database yet.
 */
const MISSING_TABLE_CODES = new Set(["PGRST205", "PGRST106", "42P01"]);

/**
 * Groups a librarian has already judged not to be duplicates (0153).
 *
 * A FAILED read returns no fingerprints, which means every dismissed group
 * comes BACK into the queue — deliberately the safe direction. The opposite
 * default would hide real duplicates because a table was briefly unreachable,
 * and a reviewer would have no way to tell that from an empty queue.
 *
 * A MISSING table is not that failure, and must not wear its warning. The
 * banner exists to say "groups you dismissed are showing again"; where the
 * table has never existed no group was ever dismissed, so there is nothing to
 * be showing again and nothing to warn about. That window is real — the code
 * can reach a database a minute before its migration does — and a warning that
 * appears on every load of a feature nobody has used yet is how the warning
 * that matters stops being read.
 */
export async function loadDismissals(): Promise<{ rows: DismissalRow[]; unavailable: boolean }> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("duplicate_dismissals")
    .select("fingerprint, book_ids, note, dismissed_at, dismissed_by")
    .order("dismissed_at", { ascending: false })
    .limit(500);
  if (error) return { rows: [], unavailable: !MISSING_TABLE_CODES.has(error.code) };
  return { rows: (data ?? []) as DismissalRow[], unavailable: false };
}
