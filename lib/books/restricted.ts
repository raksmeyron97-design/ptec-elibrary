// lib/books/restricted.ts
//
// Which books may NOT have their text quoted, cited by page, or used to
// ground an answer: `file_access = 'catalogue_only'` (0151) OR an audience
// other than `public` (0187, Institutional Book Access Phase 5).
//
// A members-only book's text is excluded for EVERYONE, members included, in
// the MVP (owner decision Q3). That is what keeps this ONE viewer-neutral set
// — and with it every shared search cache — correct: nothing here depends on
// who is asking. Per-viewer evidence would need a per-request exclude list
// and `private, no-store` on everything carrying that text (Phase 5b).
//
// Lives beside lib/books/access.ts, not under lib/ai/, because it is a fact
// about BOOKS that two different subsystems need: the assistant's evidence
// legs and native search's "found inside" page hits. One set, one rule.
//
// ── Why this needs a module at all ───────────────────────────────────────────
//
// The evidence legs query `book_pages` and `book_chunks` directly, and those
// tables have no foreign key to `books` — they are polymorphic over
// `(record_type, record_id)` like every other index table here. So there is
// no join to hang a policy on, and a per-row lookup would be an N+1 against
// the hottest path in the AI.
//
// One small set, resolved once and cached under the tag the book save path
// already fires, is the same shape as lib/learning-paths/membership-index.ts:
// the whole answer for the whole library costs less than one book's page rows.
//
// ── The record stays; the CONTENTS stop ──────────────────────────────────────
//
// A catalogue-only book is still in the library. It is still findable by
// title, still recommendable, still a legitimate answer to "do you have X".
// What stops is republishing what is inside it.
//
// ── Fail-closed, and what that costs ─────────────────────────────────────────
//
// If this read fails, callers must suppress BOOK evidence rather than admit
// it. This is a rights boundary, not a quality gate: admitting text the
// library has withdrawn is not a degraded answer, it is the thing the
// setting exists to prevent. The practical cost is near zero, because the
// read that failed is against the same database the rest of the request
// needs anyway — answers degrade to catalogue level for as long as the
// database is unreachable, which is also how long they would have been
// degraded regardless.

import "server-only";

import { unstable_cache } from "next/cache";
import { BOOK_ACCESS_TAG } from "@/lib/books/access-tag";
import { createServiceClient } from "@/lib/supabase/server";

export type RestrictedBooks =
  /** The set is known. Empty is a real answer: nothing is restricted. */
  | { ok: true; ids: ReadonlySet<string> }
  /** The set could NOT be determined. Callers must suppress book evidence. */
  | { ok: false; ids: null };

/**
 * A `column does not exist` error is not a failure to answer — it is a
 * database on which no book CAN be restricted by that column, because the
 * column that would say so has not been created. That is a certainty, not a
 * guess, so it narrows the question rather than failing closed. Without this,
 * a deploy that reaches an older database would suppress every book's
 * evidence across the whole assistant.
 */
function columnMissing(error: { code?: string; message?: string }, column: string): boolean {
  const message = error.message ?? "";
  if (!(error.code === "42703" || error.code === "PGRST204" || /does not exist|could not find/i.test(message))) return false;
  return new RegExp(column, "i").test(message);
}

/** Both restrictions, one read: the shape every database from 0187 on answers. */
export const RESTRICTED_FILTER = "file_access.eq.catalogue_only,audience_scope.neq.public";

type Read = { data: { id: unknown }[] | null; error: { code?: string; message?: string } | null };

/**
 * The restricted ids, asked in three steps that each only ever NARROW the
 * question by a column the database provably lacks.
 *
 * The trap this order exists for (recorded at Gate 1): the old code treated
 * ANY undefined-column error as "nothing is restricted". With `audience_scope`
 * added to the same query, a database without 0187 would have answered 42703
 * and switched catalogue_only protection OFF with it. So a missing
 * `audience_scope` falls back to the catalogue-only question — never to the
 * empty set — and only a missing `file_access` (pre-0151, where nothing can be
 * restricted at all) is empty. Any other error throws.
 */
export async function readRestrictedIds(
  ask: (filter: { or: string } | { eq: [string, string] }) => PromiseLike<Read>,
): Promise<string[]> {
  const ids = (r: Read) => (r.data ?? []).map((row) => row.id as string);

  const both = await ask({ or: RESTRICTED_FILTER });
  if (!both.error) return ids(both);
  if (!columnMissing(both.error, "audience_scope")) {
    if (columnMissing(both.error, "file_access")) return [];
    // THROWN, never returned: unstable_cache stores what a function
    // returns, so returning a failure here would persist it for the whole
    // revalidate window — the poisoned-entry trap SEO 4.0 §5.2d recorded
    // against getCollectionStats(). A throw propagates and caches nothing.
    throw new Error(`restricted-book read failed: ${both.error.message}`);
  }

  const catalogueOnly = await ask({ eq: ["file_access", "catalogue_only"] });
  if (!catalogueOnly.error) return ids(catalogueOnly);
  if (columnMissing(catalogueOnly.error, "file_access")) return [];
  throw new Error(`restricted-book read failed: ${catalogueOnly.error.message}`);
}

const loadRestrictedBookIds = unstable_cache(
  async (): Promise<string[]> => {
    const db = createServiceClient();
    return readRestrictedIds((filter) => {
      const q = db.from("books").select("id");
      return "or" in filter ? q.or(filter.or) : q.eq(filter.eq[0], filter.eq[1]);
    });
  },
  // The key changed with the predicate (0187): an entry cached under the old
  // key answered a narrower question and must not be served for this one.
  ["ai-restricted-book-ids-v2"],
  // The `books` tag is fired by revalidateBook() on every save, so a
  // librarian's change takes effect on the next request rather than at the
  // end of a timer. The hour is only a backstop.
  { revalidate: 3600, tags: ["books", BOOK_ACCESS_TAG] },
);

export async function getRestrictedBookIds(): Promise<RestrictedBooks> {
  try {
    return { ok: true, ids: new Set(await loadRestrictedBookIds()) };
  } catch {
    return { ok: false, ids: null };
  }
}

/** A row far enough along to be judged: which record does it come from? */
export interface RecordRef {
  record_type: string;
  record_id: string;
}

/**
 * Drop every row belonging to a book whose contents may not be republished.
 *
 * When the set is unknown, EVERY book row is dropped — the fail-closed half.
 * Rows from theses, publications and anything else are untouched: 0151 is a
 * policy on `books`, and applying it to resources it does not describe would
 * be a different bug.
 */
export function dropRestrictedRows<T extends RecordRef>(
  rows: readonly T[],
  restricted: RestrictedBooks,
): T[] {
  if (restricted.ok && restricted.ids.size === 0) return [...rows];
  return rows.filter((r) => {
    if (r.record_type !== "book") return true;
    return restricted.ok ? !restricted.ids.has(r.record_id) : false;
  });
}

/** The ids as an array, for passing to an RPC. Empty when unknown. */
export function restrictedIdList(restricted: RestrictedBooks): string[] {
  return restricted.ok ? [...restricted.ids] : [];
}
