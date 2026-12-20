/**
 * Read every row of a PostgREST query, page by page, up to a hard cap.
 *
 * ── Why this exists ─────────────────────────────────────────────────────────
 * The self-hosted PostgREST runs with `PGRST_DB_MAX_ROWS=1000`
 * (infra/supabase/docker-compose.yml, supabase/config.toml `max_rows`). A
 * `.limit(20_000)` does NOT override that: the server silently returns the
 * first 1,000 rows and no error. During the 2026-12-20 search storm that
 * meant the detection pass and the console both saw only the newest 1,000
 * events: the console's timeline lost the storm's own hours, and the
 * Monitoring-health card read "1,000 events in the window" — a cap, not a
 * count.
 *
 * Paging with `.range()` asks for one page at a time and stops at a short
 * page (end of data) or at `max` (the memory bound the caller already had).
 *
 * PURE apart from the callback, so it is tested without a database.
 */

export const POSTGREST_PAGE_SIZE = 1000;

export interface PageResult<T> {
  data: T[] | null;
  error: { code?: string; message: string } | null;
}

export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  max: number,
  pageSize = POSTGREST_PAGE_SIZE,
): Promise<PageResult<T> & { truncated: boolean }> {
  const rows: T[] = [];
  while (rows.length < max) {
    const from = rows.length;
    const to = Math.min(from + pageSize, max) - 1;
    const { data, error } = await fetchPage(from, to);
    if (error) return { data: rows.length ? rows : null, error, truncated: false };
    const page = data ?? [];
    rows.push(...page);
    // A short page is the end of the data. A page shorter than asked for
    // but non-empty can also mean the server's own cap is below pageSize;
    // either way, asking again from the new offset is still correct, so only
    // an EMPTY page or a page below the requested size ends the loop.
    if (page.length < to - from + 1) return { data: rows, error: null, truncated: false };
  }
  return { data: rows, error: null, truncated: true };
}
