// lib/books/restricted-chunks.ts
//
// The one way a PUBLIC surface reads semantic chunks across the whole corpus.
//
// `match_book_chunks` takes the restricted-book list as a PARAMETER
// (`p_exclude_ids`, 0151) and defaults it to '{}', so a caller that forgets to
// pass it gets every book's text back — catalogue-only books included. That
// is exactly what two public callers did: `/search`'s semantic "found inside"
// passages and `/api/search`'s chunk snippets each called the RPC bare and
// turned whatever came back into a snippet in the HTTP response.
//
// This helper is the boundary both of them now go through, and it applies the
// rule the assistant's own semantic leg (lib/ai/retrieval.ts) already applies,
// in the same two halves:
//
//   1. `p_exclude_ids` keeps restricted books out of the ANN candidate set —
//      an optimisation, so they cannot crowd out passages the reader may see;
//   2. `dropRestrictedRows()` after the call is what makes it CORRECT,
//      including when the restricted set could not be read at all (then every
//      book row is refused — fail-closed — while theses and publications,
//      which 0151 does not describe, pass untouched).
//
// Nothing a caller receives from here can belong to a restricted book, so the
// snippet a caller builds from it cannot quote one.
//
// Scoped ("ask this book") retrieval uses `match_record_chunks` and is guarded
// by resolveRecord() refusing to resolve a restricted book; it does not come
// through here.

import "server-only";

import type { createServiceClient } from "@/lib/supabase/server";
import {
  dropRestrictedRows,
  getRestrictedBookIds,
  restrictedIdList,
} from "@/lib/books/restricted";

/** One row of `match_book_chunks` (0151), as the SQL returns it. */
export interface MatchedChunkRow {
  source: string;
  record_id: string;
  ref: string | null;
  title: string | null;
  author: string | null;
  cover_url: string | null;
  page_no: number;
  content: string | null;
  similarity: number;
}

export interface UnscopedChunkQuery {
  queryEmbedding: number[];
  matchCount: number;
  minSimilarity: number;
}

export type UnscopedChunkResult =
  | { ok: true; rows: MatchedChunkRow[] }
  | { ok: false; rows: []; error: string };

type Db = Pick<ReturnType<typeof createServiceClient>, "rpc">;

/**
 * Semantic chunks across the whole corpus, with every row of a restricted
 * book removed before the caller sees it.
 *
 * Rows keep the RPC's similarity order; only removals happen here.
 */
export async function matchUnscopedBookChunks(
  db: Db,
  input: UnscopedChunkQuery,
): Promise<UnscopedChunkResult> {
  const restricted = await getRestrictedBookIds();

  const { data, error } = await db.rpc("match_book_chunks", {
    query_embedding: input.queryEmbedding,
    match_count: input.matchCount,
    min_similarity: input.minSimilarity,
    p_exclude_ids: restrictedIdList(restricted),
  });
  if (error) return { ok: false, rows: [], error: error.message };

  const rows = (data ?? []) as MatchedChunkRow[];
  // The RPC names the record type `source`; dropRestrictedRows reads
  // `record_type`. Judge an index-tagged projection rather than reshaping the
  // rows themselves, so callers get back exactly what the SQL returned.
  const kept = new Set(
    dropRestrictedRows(
      rows.map((r, i) => ({ record_type: r.source, record_id: r.record_id, i })),
      restricted,
    ).map((r) => r.i),
  );
  return { ok: true, rows: rows.filter((_, i) => kept.has(i)) };
}
