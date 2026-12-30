// lib/ai/retrieval.ts
// All database and embedding access for the assistant, behind one adaptive
// policy. Server-only.
//
// Two things this module fixes outright:
//
//  1. ONE embedder for both sides of every vector search. /api/ask used to
//     query `books.embedding` — filled with gemini-embedding-001 /
//     RETRIEVAL_DOCUMENT vectors — using text-embedding-004 query vectors, so
//     its "semantic search" compared points from two unrelated spaces and the
//     route quietly fell through to keyword search on every request while
//     still paying for the embedding call (audit §2.1).
//
//  2. A QUERY BUDGET. Keyword-first for anything a plain ilike can answer,
//     semantic only when keyword comes up short. The common book search costs
//     one query and zero embeddings; a PDF question costs one embedding and
//     one RPC (§18).

import "server-only";

import { createServiceClient } from "@/lib/supabase/server";
import {
  dropRestrictedRows,
  getRestrictedBookIds,
  restrictedIdList,
} from "@/lib/books/restricted";
import { getSiteConfig } from "@/lib/system-settings/config";
import { LIBRARY_INFO, type LibraryInfoTopic } from "@/lib/library-info";
import { EMBEDDING_DIM, EMBEDDING_MODEL } from "./models";
import { embeddingsConfigured, getAIProvider } from "./provider";
import { cacheKey, cached } from "./cache";
import { filterTokens, orFilter, sanitizeFilterTerm } from "./guardrails";
import { byGrade, gradeTitleClauses, gradeTitlePattern, gradesIn } from "@/lib/search/grade";
import { normalizeQuery } from "./intent";
import { MAX_RESULTS } from "./token-budget";
import type { AILocale, ResultKind, SearchResult } from "./response";
import type { CompactWork } from "./context";
import { EMPTY_RETRIEVAL, type RetrievalOutcome } from "./plan";
import {
  EVIDENCE_LIMITS,
  applyEvidenceBoosts,
  balanceByDocument,
  definitionSignal,
  diversify,
  dropNearDuplicates,
  fuseEvidence,
  mergeAdjacentPages,
  lexicalScore,
  minLexicalScore,
  queryTerms,
  requiredTerms,
  spreadPages,
  workSimilarityFloor,
  type EvidenceRecordType,
  type EvidenceSignals,
  type RetrievalMode,
  type RetrievedEvidence,
} from "./evidence";
import { orderedWordsPattern, resolveTitle } from "./entity";
import { assessPageText, isContentsPage } from "./page-quality";
import { corpusVocabulary } from "./corpus-vocabulary";
import { correctQuery, queryReadings, type QueryCorrection } from "./spellcheck";
import type { QueryFrame } from "./query";
import { pagesOf, type PageTarget } from "./page-target";
import { isbnMatchKeys, titleWithoutEdition } from "@/lib/books/duplicate-detection/normalize";
import { getResourceReadiness } from "./readiness";
import { CATALOG_MATCH_FIELDS } from "@/lib/catalogs/match-fields";
import { clausesWithinBudget } from "@/lib/db/postgrest-url";
import { makeSnippet } from "@/lib/search/snippet";
import { getListedAuthors } from "@/lib/authors/directory";
import { getAuthorProfile } from "@/lib/authors/profile";
import type { AuthorWork } from "@/lib/authors/types";
import { getSubjectDetail, getSubjectsWithResources, type SubjectItem } from "@/lib/subjects";
import { personNameKey } from "@/lib/books/duplicate-detection/normalize";
import { normalizeSearchText } from "@/lib/search/normalize";
import { rankWorks } from "./work-ranking";
import { matchLearningPaths } from "./learning-path-match";
import { articlePath, ARTICLES_BASE_PATH } from "@/lib/journals/urls";

const COVERS_URL = process.env.NEXT_PUBLIC_R2_COVERS_URL ?? "";

/** Cards a resolved author/subject hub shows before pointing at its page. */
const HUB_RESULT_LIMIT = 5;
/** Subjects named in the "what subjects do you have" overview line. */
const SUBJECT_OVERVIEW_LIMIT = 10;

/** Semantic thresholds. Chunks are held to a higher bar than work metadata
 *  because a weak page match produces a confident-sounding wrong citation.
 *  The work floor is per-script and lives with the other pure retrieval
 *  policy in lib/ai/evidence.ts — see `WORK_SIMILARITY_FLOOR` for the
 *  measurement that set it. */
/**
 * The floor a chunk must clear to be evidence at all.
 *
 * This is an ABSOLUTE cosine cut-off in the embedding provider's own space,
 * and that space is not centred at zero — so a value chosen to look small is
 * not a weak filter, it is no filter. Measured against production (Gemini
 * text-embedding-004, 270 books, `scripts/calibrate-chunk-threshold.ts`,
 * 29 verified scoped questions vs 3 subjects the library does not hold):
 *
 *            top-1 similarity   min     p05     median   max
 *   on-topic  (question the book answers)  0.684   0.698   0.753   0.826
 *   off-topic (subject it does not hold)   0.611   0.616   0.662   0.704
 *
 * At the previous 0.3 the two are indistinguishable — 29/29 off-topic
 * questions were admitted, every scoped question retrieved four passages
 * whatever it asked, and `no-evidence correctness` measured 0/8: a question
 * about zebrafish cardiac regeneration came back with four pages of a
 * research-methods textbook, which is the raw material a confident wrong
 * answer is written from.
 *
 * 0.70 is the measured knee: it keeps 27/29 on-topic top-1 hits and admits
 * 1/29 off-topic. The distributions do overlap (on-topic min 0.684 sits below
 * off-topic max 0.704), so this cannot be lossless in both directions; it is
 * set where the loss is two weak semantic hits — both of which still have the
 * lexical leg — rather than twenty-nine false ones. Re-measure with that
 * script before moving it, and re-measure it AT ALL if the embedding provider
 * changes: the number is a property of the model, not of the library.
 */
const CHUNK_MIN_SIMILARITY = 0.7;
/** How many candidates each pool fetches per result shown, so the scorer has
 *  something to choose from. */
const CANDIDATE_FACTOR = 6;
/** Keyword hits at or above this count make the semantic pass unnecessary. */
const KEYWORD_SUFFICIENT = 3;
/** Raw chars kept per retrieved passage before context compression trims it. */
const PASSAGE_CHARS = 1_000;
/** Chars either side of the matched words in the excerpt a reader sees. */
const EXCERPT_RADIUS = 90;
/**
 * Total chars offered across every page a reader NAMED, shared between them.
 *
 * The unit is different from `PASSAGE_CHARS`: a topic passage is a window
 * around a matched term and a named page is the whole page. But a range of six
 * pages at a full page each would blow `EVIDENCE_LIMITS.page_lookup` by 3×,
 * and being trimmed by the context builder is worse than being trimmed here —
 * it cuts whichever passages it reaches last, so the END of a range silently
 * disappears while the answer still claims to cover it. Sharing one budget
 * gives a single page ~1,800 characters (most of a textbook page) and a
 * six-page range ~300 each, and every page in the run is represented.
 */
const PAGE_LOOKUP_CHARS = 1_800;

// ── Shared row → UI mappers ───────────────────────────────────────────────────
export function coverUrlOf(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return raw.startsWith("http") ? raw : `${COVERS_URL}/${raw}`;
}

const ROUTE_FOR: Record<string, string> = {
  book: "/books",
  research: "/theses",
  catalog: "/catalogs",
  publication: ARTICLES_BASE_PATH,
  learning_path: "/paths",
  post: "/posts",
};

export function urlFor(source: string, ref: string): string {
  return `${ROUTE_FOR[source] ?? "/books"}/${ref}`;
}

const KIND_FOR: Record<string, ResultKind> = {
  book: "book",
  research: "research",
  catalog: "catalog",
  publication: "publication",
  learning_path: "path",
  post: "post",
};

// ── Result envelope ───────────────────────────────────────────────────────────
// The shape itself lives in ./plan (pure) so the benchmark and the decision
// tests can construct one without pulling in Supabase.
export type { RetrievalOutcome } from "./plan";

function emptyOutcome(): RetrievalOutcome {
  return { ...EMPTY_RETRIEVAL };
}

// ── Embedding ─────────────────────────────────────────────────────────────────
/**
 * Query-side embedding, cached by normalized text. Returns null rather than
 * throwing: every caller has a keyword path to fall back to, and an embedding
 * outage must degrade search, not break it (§26).
 */
export async function embedQuery(
  text: string,
): Promise<{ vector: number[] | null; ms: number; cacheHit: boolean }> {
  const normalized = normalizeQuery(text);
  if (!normalized) return { vector: null, ms: 0, cacheHit: false };

  const key = cacheKey([EMBEDDING_MODEL, EMBEDDING_DIM, normalized]);
  const started = Date.now();
  try {
    const { value, hit } = await cached<number[] | null>("embedding", key, async () => {
      // The provider picks the backend (Ollama or Gemini) and guarantees the
      // vector is in the index's space; the cache key above carries the
      // model + dimension so a provider switch can never serve a stale one.
      if (!embeddingsConfigured()) return null;
      const vector = await getAIProvider().embedQuery(normalized);
      return vector?.length ? vector : null;
    });
    return { vector: value, ms: hit ? 0 : Date.now() - started, cacheHit: hit };
  } catch (err) {
    console.error("[ai/retrieval] embedding failed:", err instanceof Error ? err.message : err);
    return { vector: null, ms: Date.now() - started, cacheHit: false };
  }
}

// ── Keyword search, one table per resource type ───────────────────────────────
type Db = ReturnType<typeof createServiceClient>;

/* eslint-disable @typescript-eslint/no-explicit-any */

const BOOK_CARD_SELECT =
  "slug, title, cover_url, description, department, published_at, download_count, authors(name), categories(name)";

async function keywordBooks(db: Db, query: string, limit: number) {
  const tokens = filterTokens(query);
  if (!tokens.length) return [];
  // The whole phrase is also asked for as its WORDS IN ORDER. The literal
  // phrase clause cannot match a stored title once `sanitizeFilterTerm` has
  // removed the parentheses of "(3rd Edition)" — which is every
  // edition-suffixed title in the collection.
  const ordered = orderedWordsPattern(query);
  const clauses = [orFilter(["title", "description"], tokens), ordered ? `title.ilike.${ordered}` : ""]
    .filter(Boolean)
    .join(",");
  const { data, error } = await db
    .from("books")
    .select(BOOK_CARD_SELECT)
    .eq("is_published", true)
    .or(clauses)
    // Popularity orders the POOL, not the answer. Fetching exactly `limit`
    // rows here made downloads the ranking: an exactly-named title that is not
    // among the most-downloaded books sharing a word with the query never
    // reached the caller at all. `rankWorks` scores what this returns.
    .order("download_count", { ascending: false })
    .limit(limit * CANDIDATE_FACTOR);
  if (error) {
    console.error("[ai/retrieval] books keyword search:", error.message);
    return [];
  }
  return (data ?? []) as any[];
}

/**
 * Books whose TITLE carries the grade the reader named, in either script
 * (lib/search/grade.ts). Its own query rather than more tokens in
 * `keywordBooks`: that pool is capped by downloads, and popular books sharing
 * a word such as "teaching" filled it before a single grade title arrived.
 * The pattern is exact (grade 1 does not find grade 10); `byGrade` still
 * checks every row, since the semantic leg can bring any title.
 */
const GRADE_POOL = 30;

async function gradeBooks(db: Db, grades: readonly number[]) {
  const clauses = gradeTitleClauses(["title"], grades);
  if (!clauses.length) return [];
  const { data, error } = await db
    .from("books")
    .select(BOOK_CARD_SELECT)
    .eq("is_published", true)
    .or(clauses.join(","))
    .order("download_count", { ascending: false })
    .limit(GRADE_POOL);
  if (error) {
    console.error("[ai/retrieval] books grade search:", error.message);
    return [];
  }
  return (data ?? []) as any[];
}

const CATALOG_CARD_SELECT = "slug, title, author, cover_url, description, category, year, isbn";
/** Slots kept for print when both an e-book and a shelf book match. */
const SHELF_SLOTS = 2;

/**
 * Print books on the library's shelves (the Physical Library).
 *
 * "Find books about X" used to search e-books only, over a library that also
 * holds thousands of catalogued print books, so a reader was told the library
 * had nothing on a subject with a shelf of it. Matched on the same columns as
 * /search and /catalogs. Nothing here says whether a copy is in: that claim
 * belongs to lib/catalogs/availability-live.ts, and the record page makes it.
 */
async function keywordCatalog(db: Db, query: string, grades: readonly number[], limit: number) {
  const tokens = filterTokens(query);
  if (!tokens.length) return [];
  const ordered = orderedWordsPattern(query);
  const clauses = clausesWithinBudget([
    ...(ordered ? [`title.ilike.${ordered}`] : []),
    ...gradeTitleClauses(["title"], grades),
    ...CATALOG_MATCH_FIELDS.flatMap((field) => tokens.map((t) => `${field}.ilike.%${t}%`)),
  ]);
  const { data, error } = await db
    .from("catalog_books")
    .select(CATALOG_CARD_SELECT)
    .eq("is_active", true)
    .or(clauses.join(","))
    .order("title", { ascending: true })
    .limit(limit * CANDIDATE_FACTOR * 2);
  if (error) {
    console.error("[ai/retrieval] catalogue keyword search:", error.message);
    return [];
  }
  return (data ?? []) as any[];
}

function catalogRow(c: any): { result: SearchResult; work: CompactWork } {
  const author = c.author?.trim() || "Unknown";
  return {
    result: {
      slug: c.slug,
      title: c.title,
      author,
      coverUrl: coverUrlOf(c.cover_url),
      url: `/catalogs/${c.slug}`,
      type: "catalog",
    },
    work: {
      title: c.title,
      author,
      kind: "Print book",
      summary: c.description ?? undefined,
      year: c.year ? String(c.year) : undefined,
    },
  };
}

/** Both libraries on one short list: print never crowds e-books out, nor the reverse. */
function shareSlots<T extends { result: SearchResult }>(ranked: readonly T[], limit: number): T[] {
  const print = ranked.filter((r) => r.result.type === "catalog");
  const rest = ranked.filter((r) => r.result.type !== "catalog");
  const forPrint = Math.min(print.length, Math.max(SHELF_SLOTS, limit - rest.length));
  const kept = new Set<T>([...rest.slice(0, limit - forPrint), ...print.slice(0, forPrint)]);
  return ranked.filter((r) => kept.has(r));
}

async function keywordTheses(db: Db, query: string, limit: number) {
  const tokens = filterTokens(query);
  if (!tokens.length) return [];
  const { data, error } = await db
    .from("research_reports")
    .select("id, slug, title, cover_url, abstract, author_names, program, subject, academic_year")
    .eq("is_published", true)
    .or(orFilter(["title", "abstract", "author_names"], tokens))
    .order("view_count", { ascending: false })
    .limit(limit * CANDIDATE_FACTOR);
  if (error) {
    console.error("[ai/retrieval] theses keyword search:", error.message);
    return [];
  }
  return (data ?? []) as any[];
}

async function keywordPosts(db: Db, query: string, limit: number) {
  const tokens = filterTokens(query);
  if (!tokens.length) return [];
  const { data, error } = await db
    .from("posts")
    .select("slug, title, cover_url, excerpt, category, created_at")
    .eq("is_published", true)
    .or(orFilter(["title", "excerpt"], tokens))
    .order("created_at", { ascending: false })
    .limit(limit * CANDIDATE_FACTOR);
  if (error) {
    console.error("[ai/retrieval] posts keyword search:", error.message);
    return [];
  }
  return (data ?? []) as any[];
}

function bookRow(b: any): { result: SearchResult; work: CompactWork; popularity: number } {
  return {
    result: {
      slug: b.slug,
      title: b.title,
      author: b.authors?.name ?? "Unknown",
      coverUrl: coverUrlOf(b.cover_url),
      url: `/books/${b.slug}`,
      type: "book",
    },
    work: {
      title: b.title,
      author: b.authors?.name ?? "Unknown",
      kind: b.categories?.name ?? b.department ?? undefined,
      summary: b.description ?? undefined,
      year: b.published_at ? String(b.published_at).slice(0, 4) : undefined,
    },
    popularity: Number(b.download_count ?? 0),
  };
}

/**
 * A title pool and the claim it makes.
 *
 * `ordered` — every row's title contains the query's words, in order. These
 *   are about the topic and belong in the result pool even when none of them
 *   is the work the reader named: a Khmer topic word that sits in thirty
 *   descriptions used to push the three books whose TITLE carries it out of
 *   the popularity-capped pool entirely.
 * `fuzzy`  — a trigram index thinks these titles LOOK like the query. That is
 *   a claim about spelling, and it is the only thing this library has that
 *   tolerates a typo in a title, so it must keep feeding `resolveTitle`. It
 *   must NOT feed the result pool: `resolveTitle` admits a row only when every
 *   word of the query sits within one edit of a title word, and when it admits
 *   none, the honest reading is that no title resembles the query. Merging
 *   them anyway is how "រកសៀវភៅអំពីការរុករករ៉ែក្នុងលំហ" — find books about
 *   space mining — answered "found 5 books" over a collection holding none,
 *   with the semantic floor correctly refusing all of them one line earlier.
 */
interface TitlePool {
  rows: any[];
  via: "ordered" | "fuzzy" | "none";
}

const EMPTY_TITLE_POOL: TitlePool = { rows: [], via: "none" };

/**
 * Catalogue rows whose title could be the work `name` names: the words in
 * order, with and without an edition marker, ten rows by popularity. The
 * caller confirms with `resolveTitle` — this only builds the pool.
 *
 * `via` says which leg produced them, and the caller must honour it. The two
 * legs make different claims: `ordered` rows carry the query's words in their
 * title, so they are about the topic whether or not one of them IS the work;
 * `fuzzy` rows merely LOOK like the query to a trigram index, which is a claim
 * about spelling and about nothing else. See `TitlePool`.
 */
async function namedBookRows(db: Db, name: string): Promise<TitlePool> {
  const patterns = new Set<string>();
  const whole = orderedWordsPattern(name);
  if (whole) patterns.add(whole);
  const base = orderedWordsPattern(titleWithoutEdition(name));
  if (base) patterns.add(base);
  if (!patterns.size) return EMPTY_TITLE_POOL;
  const { data, error } = await db
    .from("books")
    .select(BOOK_CARD_SELECT)
    .eq("is_published", true)
    .or([...patterns].map((p) => `title.ilike.${p}`).join(","))
    .order("download_count", { ascending: false })
    .limit(10);
  if (error) {
    console.error("[ai/retrieval] named book rows:", error.message);
    return EMPTY_TITLE_POOL;
  }
  if (data?.length) return { rows: data as any[], via: "ordered" };

  // Nothing carries the words in order — a typo, most likely. The trigram
  // RPC the search page uses returns look-alike titles; `resolveTitle` then
  // admits one only when every word of the query sits within one edit of a
  // title word, so "Practicl Reserch Methods" resolves and "research methods
  // handbook" does not.
  try {
    const { data: fuzzy } = await db.rpc("search_library_fuzzy", { query_text: name.slice(0, 120), match_count: 8 });
    const slugs = ((fuzzy ?? []) as { source: string; ref: string }[])
      .filter((r) => r.source === "book" && r.ref)
      .map((r) => r.ref);
    if (!slugs.length) return EMPTY_TITLE_POOL;
    const { data: rows } = await db
      .from("books")
      .select(BOOK_CARD_SELECT)
      .eq("is_published", true)
      .in("slug", slugs)
      .limit(8);
    return { rows: (rows ?? []) as any[], via: "fuzzy" };
  } catch {
    return EMPTY_TITLE_POOL;
  }
}

/** The book an ISBN identifies, in whichever form the cataloguer stored it. */
async function bookByIsbn(db: Db, isbn: string, table: "books" | "catalog_books" = "books"): Promise<any | null> {
  const keys = isbnMatchKeys(isbn);
  if (!keys.length) return null;
  // The column holds whatever the cataloguer typed — "0-415-27410-9",
  // "0415274109", "978 0 415 27410 4". `books_isbn_digits_idx` (0130) indexes
  // the stripped digits, but PostgREST cannot address that expression, so
  // each key is asked for with a wildcard between every character (any
  // separator, or none) and the rows are then confirmed digit-for-digit.
  const loose = (k: string) => `%${k.split("").join("%")}%`;
  const { data, error } = await db
    .from(table)
    .select(table === "books" ? BOOK_CARD_SELECT + ", isbn" : CATALOG_CARD_SELECT)
    .eq(table === "books" ? "is_published" : "is_active", true)
    .or(keys.map((k) => `isbn.ilike.${loose(k)}`).join(","))
    .limit(8);
  if (error || !data?.length) return null;
  const rows = data as any[];
  return rows.find((r) => isbnMatchKeys(r.isbn).some((k) => keys.includes(k))) ?? null;
}

function thesisRow(r: any): { result: SearchResult; work: CompactWork } {
  const ref = r.slug ?? r.id;
  return {
    result: {
      slug: ref,
      title: r.title,
      author: r.author_names ?? "Unknown",
      coverUrl: coverUrlOf(r.cover_url),
      url: `/theses/${ref}`,
      type: "research",
    },
    work: {
      title: r.title,
      author: r.author_names ?? "Unknown",
      kind: r.subject ?? r.program ?? undefined,
      summary: r.abstract ?? undefined,
      year: r.academic_year ?? undefined,
    },
  };
}

function postRow(p: any): { result: SearchResult; work: CompactWork } {
  return {
    result: {
      slug: p.slug,
      title: p.title,
      author: p.category ?? "News",
      coverUrl: coverUrlOf(p.cover_url),
      url: `/posts/${p.slug}`,
      type: "post",
    },
    work: {
      title: p.title,
      author: p.category ?? "News",
      kind: "News",
      summary: p.excerpt ?? undefined,
      year: p.created_at ? String(p.created_at).slice(0, 4) : undefined,
    },
  };
}

// ── Semantic work search ──────────────────────────────────────────────────────
async function semanticWorks(
  db: Db,
  vec: number[],
  limit: number,
  types: ReadonlySet<ResultKind> | undefined,
  floor: number,
): Promise<Array<{ result: SearchResult; work: CompactWork }>> {
  const { data, error } = await db.rpc("match_library", {
    query_embedding: vec,
    match_count: Math.max(limit * 2, 8),
    min_similarity: floor,
  });
  if (error) {
    console.error("[ai/retrieval] match_library:", error.message);
    return [];
  }
  const out: Array<{ result: SearchResult; work: CompactWork }> = [];
  for (const r of (data ?? []) as any[]) {
    const kind = KIND_FOR[r.source] ?? "book";
    if (types && !types.has(kind)) continue;
    out.push({
      result: {
        slug: r.ref,
        title: r.title,
        author: r.author ?? "Unknown",
        coverUrl: coverUrlOf(r.cover_url ?? null),
        url: urlFor(r.source, r.ref),
        type: kind,
      },
      work: { title: r.title, author: r.author ?? "Unknown", kind: r.category ?? undefined },
    });
    if (out.length >= limit) break;
  }
  return out;
}

/* eslint-enable @typescript-eslint/no-explicit-any */

// ── Public API ────────────────────────────────────────────────────────────────
export interface SearchOptions {
  /** Which collections to search. Defaults to books. */
  types?: readonly ResultKind[];
  limit?: number;
  /** Skip the semantic pass entirely (used when the query is an exact title). */
  keywordOnly?: boolean;
  /** A work the question NAMED (lib/ai/query.ts) — resolved exactly, first. */
  entity?: string;
  /** An ISBN the question carried — the strongest identity there is. */
  isbn?: string;
}

/**
 * Adaptive catalog search (§17).
 *
 * Keyword first — one indexed `ilike` fan-out over the requested table. If it
 * returns enough strong hits, we stop: no embedding call, no vector scan, one
 * DB query. Only a thin keyword result triggers the semantic pass, which is
 * where conceptual questions ("books about how children learn to read") are
 * actually answered.
 *
 * Results are cached under the normalized query, so the same question from two
 * users in the same five minutes costs one round of work.
 */
export async function searchWorks(
  rawQuery: string,
  opts: SearchOptions = {},
): Promise<RetrievalOutcome> {
  const started = Date.now();
  const out = emptyOutcome();
  const query = sanitizeFilterTerm(rawQuery);
  if (!query) return out;

  const limit = opts.limit ?? MAX_RESULTS;
  const types = new Set<ResultKind>(opts.types ?? ["book"]);
  const named = opts.entity?.trim() || query;
  // An ISBN or a named work is identity; a grade only narrows a topic search.
  const grades = opts.isbn || opts.entity ? [] : gradesIn(query);
  const key = cacheKey([
    "works", normalizeQuery(query), [...types].sort().join("+"), limit, opts.keywordOnly,
    normalizeQuery(named), opts.isbn,
  ]);

  const { value, hit } = await cached<{
    results: SearchResult[];
    works: CompactWork[];
    entity?: RetrievalOutcome["entity"];
    dbQueries: number;
    embeddingMs: number;
    fallback?: RetrievalOutcome["fallback"];
  }>("retrieval", key, async () => {
    const db = createServiceClient();
    let dbQueries = 0;
    let embeddingMs = 0;

    // An ISBN is identity, not a search: one row or none — never the
    // semantic neighbours of a thirteen-digit string.
    if (opts.isbn) {
      dbQueries++;
      const row = await bookByIsbn(db, opts.isbn);
      let card: { result: SearchResult; work: CompactWork } | null = row ? bookRow(row) : null;
      if (!card && types.has("catalog")) {
        dbQueries++;
        const print = await bookByIsbn(db, opts.isbn, "catalog_books");
        card = print ? catalogRow(print) : null;
      }
      return {
        results: card ? [card.result] : [],
        works: card ? [card.work] : [],
        entity: card ? { slug: card.result.slug, title: card.result.title, band: "exact", via: "isbn" as const } : undefined,
        dbQueries,
        embeddingMs,
        fallback: "keyword" as const,
      };
    }

    const rows: Array<{ result: SearchResult; work: CompactWork; popularity?: number }> = [];
    // The named-work resolution runs beside the token pool, not after it: the
    // pool is capped by popularity and the work the reader named is exactly
    // the row that cap used to drop (docs/AI_BRAIN_2_AUDIT.md §3).
    const namedRows = types.has("book") ? namedBookRows(db, named) : Promise.resolve(EMPTY_TITLE_POOL);
    if (types.has("book")) {
      dbQueries += 2;
      rows.push(...(await keywordBooks(db, query, limit)).map(bookRow));
      if (gradeTitlePattern(grades)) {
        dbQueries++;
        const pooled = new Set(rows.map((r) => r.result.url));
        for (const r of await gradeBooks(db, grades)) {
          const card = bookRow(r);
          if (pooled.has(card.result.url)) continue;
          pooled.add(card.result.url);
          rows.push(card);
        }
      }
    }
    // Print is searched beside the e-books and kept apart until the ranking:
    // counted with them, three shelf titles would switch the semantic pass off
    // for a question no e-book answers by keyword.
    const shelf = types.has("catalog") ? keywordCatalog(db, query, grades, limit) : Promise.resolve([]);
    if (types.has("research")) {
      dbQueries++;
      rows.push(...(await keywordTheses(db, query, limit)).map(thesisRow));
    }
    if (types.has("post")) {
      dbQueries++;
      rows.push(...(await keywordPosts(db, query, limit)).map(postRow));
    }
    const titled = await namedRows;
    // ORDERED title matches join the pool whether or not one of them IS the
    // work: the token pool is capped by popularity, and a Khmer topic word
    // that sits in thirty descriptions pushed the three titles that carry it
    // out of the thirty rows entirely (measured: "រកសៀវភៅអំពីគណិតវិទ្យា"
    // returned five books, none of the three whose title contains គណិតវិទ្យា).
    //
    // FUZZY matches do not. They are look-alikes from a trigram index, and
    // they reach `resolveTitle` below — which is the gate that decides whether
    // any of them is actually the named work — but nothing else. See TitlePool.
    if (titled.via === "ordered") {
      const pooled = new Set(rows.map((r) => r.result.url));
      for (const r of titled.rows) {
        const card = bookRow(r);
        if (pooled.has(card.result.url)) continue;
        pooled.add(card.result.url);
        rows.push(card);
      }
    }
    const resolved = resolveTitle(
      titled.rows.map((r) => ({ row: r, title: String(r.title ?? ""), author: r.authors?.name ?? null, popularity: Number(r.download_count ?? 0) })),
      named,
    );
    const shelfRows = await shelf;
    if (types.has("catalog")) dbQueries++;
    // A work the library holds only in print is still a work it holds.
    const resolvedPrint = resolved
      ? null
      : resolveTitle(shelfRows.map((r) => ({ row: r, title: String(r.title ?? ""), author: r.author ?? null, popularity: 0 })), named);
    const match = resolved ?? resolvedPrint;
    const entityCard: { result: SearchResult; work: CompactWork } | null = resolved
      ? bookRow(resolved.item.row)
      : resolvedPrint
        ? catalogRow(resolvedPrint.item.row)
        : null;
    const entity: RetrievalOutcome["entity"] | undefined =
      match && entityCard
        ? { slug: entityCard.result.slug, title: entityCard.result.title, band: match.match.band, via: "title" }
        : undefined;

    let fallback: RetrievalOutcome["fallback"];
    if (rows.length < KEYWORD_SUFFICIENT && !opts.keywordOnly && !entity) {
      const emb = await embedQuery(query);
      embeddingMs = emb.ms;
      if (emb.vector) {
        dbQueries++;
        const semantic = await semanticWorks(db, emb.vector, limit, types, workSimilarityFloor(query));
        const seen = new Set(rows.map((r) => r.result.url));
        for (const s of semantic) {
          if (seen.has(s.result.url)) continue;
          seen.add(s.result.url);
          rows.push(s);
        }
      } else if (rows.length === 0) {
        fallback = "no_embedding";
      }
    } else if (rows.length >= KEYWORD_SUFFICIENT) {
      fallback = "keyword";
    }

    // ONE ordering decision, over the merged pool, before anything is cut.
    // Each leg arrives in its own table's popularity/recency order, which says
    // nothing about which of them answers the question.
    // A grade the reader named is a constraint, not a word: a title naming
    // another grade is dropped, which is also what stops ថ្នាក់ទី១ (grade 1)
    // answering with grades 10–12.
    const ranked = byGrade(
      rankWorks(
        [...rows, ...shelfRows.map(catalogRow)].map((r) => ({
          ...r,
          title: r.result.title,
          author: r.result.author,
        })),
        named,
      ),
      grades,
    );
    // The resolved work leads, whatever the pool made of it.
    const ordered = entityCard
      ? [entityCard, ...ranked.filter((r) => r.result.url !== entityCard.result.url)]
      : ranked;
    const capped = shareSlots(ordered, limit);
    return {
      results: capped.map((r) => r.result),
      works: capped.map((r) => r.work),
      entity,
      dbQueries,
      embeddingMs,
      fallback,
    };
  });

  out.results = value.results;
  out.works = value.works;
  out.entity = value.entity;
  out.dbQueries = hit ? 0 : value.dbQueries;
  out.embeddingMs = hit ? 0 : value.embeddingMs;
  out.cacheHit = hit;
  out.fallback = hit ? "cache" : value.fallback;
  out.retrievalMs = Date.now() - started;
  return out;
}

/**
 * Page-level evidence for a document question, across the whole public
 * library. A thin wrapper over `retrieveEvidence` in hybrid mode — kept as a
 * named export because it is the shape the router, the tests and the token
 * benchmark already speak.
 *
 * What changed underneath: it is no longer vector-only. Before, a question
 * quoting a phrase printed on a page could return nothing while
 * /api/search/native found that page instantly, because the chunk's embedding
 * sat below the similarity floor. The lexical leg now runs alongside.
 */
export async function searchPassages(
  rawQuery: string,
  limit?: number,
  frame?: QueryFrame,
): Promise<RetrievalOutcome> {
  // The default is the MODE's own allowance, not a separate constant.
  // `MAX_PASSAGES` (3) used to be the default here, which silently overrode
  // `EVIDENCE_LIMITS.hybrid.evidence` — so the one table that is supposed to
  // hold "the token bill of every mode" did not govern the path the router
  // actually takes, and scripts/retrieval-benchmark.ts (which calls
  // `retrieveEvidence` directly) measured a budget production never used.
  return retrieveEvidence({ query: rawQuery, mode: "hybrid", limit, frame });
}

/**
 * Evidence for a comparison of two CONCEPTS ("the difference between validity
 * and reliability"): each side retrieved on its own, then balanced so neither
 * can crowd the other out. The document comparison path handles two named
 * works; this is what answers when the two sides are ideas, which used to
 * fall through to "not enough text" because no record was named.
 */
export async function retrieveConceptComparison(sides: readonly string[]): Promise<EvidenceOutcome> {
  const started = Date.now();
  const out = emptyEvidence();
  if (sides.length < 2) {
    out.retrievalMs = Date.now() - started;
    return out;
  }
  const limits = EVIDENCE_LIMITS.multi_document;
  const perSide = await Promise.all(
    sides.map((side) => retrieveEvidence({ query: side, mode: "hybrid", limit: limits.perResource, frame: "definition" })),
  );
  // Titles stay the record's own (citations are verified against them); the
  // side each passage answers travels as a fact line, not as a relabel.
  out.evidence = balanceByDocument(
    sides.map((side, i) => ({ label: side, evidence: perSide[i].evidence })),
    limits,
  ).map((e) => ({ ...e, documentLabel: undefined, conceptLabel: e.documentLabel }));
  out.passages = out.evidence;
  out.results = evidenceToResults(out.evidence);
  out.candidateCount = perSide.reduce((s, r) => s + r.candidateCount, 0);
  out.semanticAvailable = perSide.some((r) => r.semanticAvailable);
  out.dbQueries = perSide.reduce((s, r) => s + r.dbQueries, 0);
  out.embeddingMs = perSide.reduce((s, r) => s + r.embeddingMs, 0);
  out.cacheHit = perSide.every((r) => r.cacheHit);
  out.retrievalMs = Date.now() - started;
  return out;
}

/** Evidence from inside ONE resource — the "Ask this book" path. */
export async function searchRecordPassages(
  rawQuery: string,
  scope: EvidenceScope,
  limit = EVIDENCE_LIMITS.scoped.evidence,
): Promise<EvidenceOutcome> {
  return retrieveEvidence({ query: rawQuery, mode: "scoped", scope, limit });
}

/** Metadata for one book. One query. */
export async function getBookDetail(slug: string): Promise<RetrievalOutcome> {
  const started = Date.now();
  const out = emptyOutcome();
  const clean = sanitizeFilterTerm(slug);
  if (!clean) return out;

  const db = createServiceClient();
  const { data, error } = await db
    .from("books")
    .select("slug, title, cover_url, description, department, language, pages, rating, published_at, authors(name), categories(name)")
    .eq("slug", clean)
    .eq("is_published", true)
    .maybeSingle();
  out.dbQueries = 1;
  out.retrievalMs = Date.now() - started;
  if (error || !data) return out;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { result, work } = bookRow(data as any);
  out.results = [result];
  out.works = [work];
  return out;
}

/**
 * Books sharing this one's category or author.
 *
 * The pre-2.0 version filtered with `.or("categories.name.ilike.…")` on a
 * top-level query — PostgREST cannot filter an embedded resource that way
 * without `!inner`, so the filter was silently ignored and the function
 * returned "most-downloaded books minus this one" for every input (audit §2.2).
 * Filtering on the foreign keys we already have avoids the embed entirely.
 */
export async function getRelatedBooks(slug: string, limit = 4): Promise<RetrievalOutcome> {
  const started = Date.now();
  const out = emptyOutcome();
  const clean = sanitizeFilterTerm(slug);
  if (!clean) return out;

  const db = createServiceClient();
  const { data: seed } = await db
    .from("books")
    .select("id, category_id, author_id")
    .eq("slug", clean)
    .maybeSingle();
  out.dbQueries = 1;
  if (!seed) {
    out.retrievalMs = Date.now() - started;
    return out;
  }

  const filters: string[] = [];
  if (seed.category_id) filters.push(`category_id.eq.${seed.category_id}`);
  if (seed.author_id) filters.push(`author_id.eq.${seed.author_id}`);

  let q = db
    .from("books")
    .select("slug, title, cover_url, description, department, published_at, authors(name), categories(name)")
    .eq("is_published", true)
    .neq("slug", clean)
    .order("download_count", { ascending: false })
    .limit(limit);
  if (filters.length) q = q.or(filters.join(","));

  const { data, error } = await q;
  out.dbQueries = 2;
  out.retrievalMs = Date.now() - started;
  if (error) {
    console.error("[ai/retrieval] related books:", error.message);
    return out;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = ((data ?? []) as any[]).map(bookRow);
  out.results = rows.map((r) => r.result);
  out.works = rows.map((r) => r.work);
  return out;
}

// ── Research evidence (hybrid, optionally scoped) ─────────────────────────────
// The retrieval half of a grounded answer. Everything here returns
// RetrievedEvidence — a passage that knows which record and page it came from
// — so a citation can be verified against a record id rather than a title
// string, and "save this source" knows what to save.

export interface EvidenceScope {
  recordType: EvidenceRecordType;
  recordId: string;
}

const RECORD_TABLE: Record<EvidenceRecordType, string> = {
  book: "books",
  research: "research_reports",
  // `author_names` is computed by publications_with_stats (0114), not stored
  // on the base table: selecting it from `publications` makes PostgREST reject
  // the whole query, and a fetcher that swallows the error returns an empty
  // list indistinguishable from "this record has no pages".
  publication: "publications_with_stats",
};

export interface ResolvedRecord {
  recordType: EvidenceRecordType;
  recordId: string;
  slug: string;
  title: string;
  author: string;
  year: string | null;
  url: string;
}

// Row shapes for the selects below. Narrow on purpose: the Supabase client has
// no generated schema types in this repo, and `any` here would silently absorb
// a renamed column into an undefined title.
type BookRecordRow = {
  id: string;
  slug: string;
  title: string;
  published_at: string | null;
  authors: { name: string } | null;
};
type ThesisRecordRow = {
  id: string;
  slug: string | null;
  title: string;
  author_names: string | null;
  academic_year: string | null;
  published_at: string | null;
};
type PublicationRecordRow = {
  id: string;
  slug: string;
  title: string;
  author_names: string | null;
  publication_date: string | null;
};
type PageRow = { record_type: string; record_id: string; page_no: number; content: string };
type ParentMetaRow = {
  id: string;
  slug: string | null;
  title: string;
  authors?: { name: string } | null;
  author_names?: string | null;
};
type ChunkRow = {
  source: string;
  record_id: string;
  ref: string;
  title: string;
  author: string | null;
  page_no: number;
  content: string;
  similarity: number;
};

/**
 * The record a slug names, or null when it is not a published resource.
 *
 * This is the gate scoped retrieval passes through: an unpublished or unknown
 * slug resolves to nothing, so a scoped question about it retrieves nothing
 * rather than falling back to a corpus-wide search that might surface
 * something adjacent (§35 — visibility decided BEFORE retrieval).
 */
export async function resolveRecord(
  recordType: EvidenceRecordType,
  slug: string,
): Promise<ResolvedRecord | null> {
  const clean = sanitizeFilterTerm(slug);
  if (!clean) return null;
  const db = createServiceClient();

  if (recordType === "book") {
    const { data } = await db
      .from("books")
      .select("id, slug, title, published_at, authors(name)")
      .eq("slug", clean)
      .eq("is_published", true)
      .maybeSingle();
    const row = data as BookRecordRow | null;
    if (!row) return null;
    // A catalogue-only book (0151) resolves to NOTHING, exactly as an
    // unpublished slug does. "Ask this book" about a book whose contents the
    // library does not republish must retrieve nothing — not fall back to a
    // corpus-wide search that would surface something adjacent and answer as
    // if it had read the book (§35, visibility decided BEFORE retrieval).
    const restricted = await getRestrictedBookIds();
    if (!restricted.ok || restricted.ids.has(row.id)) return null;
    return {
      recordType,
      recordId: row.id,
      slug: row.slug,
      title: row.title,
      author: row.authors?.name ?? "Unknown",
      year: row.published_at ? String(row.published_at).slice(0, 4) : null,
      url: `/books/${row.slug}`,
    };
  }

  if (recordType === "research") {
    const { data } = await db
      .from("research_reports")
      .select("id, slug, title, author_names, academic_year, published_at")
      .or(`slug.eq.${clean},id.eq.${clean}`)
      .eq("is_published", true)
      .maybeSingle();
    const row = data as ThesisRecordRow | null;
    if (!row) return null;
    const ref = row.slug ?? row.id;
    return {
      recordType,
      recordId: row.id,
      slug: ref,
      title: row.title,
      author: row.author_names ?? "Unknown",
      year: row.academic_year ?? (row.published_at ? String(row.published_at).slice(0, 4) : null),
      url: `/theses/${ref}`,
    };
  }

  const { data } = await db
    .from("publications_with_stats")
    .select("id, slug, title, author_names, publication_date")
    .eq("slug", clean)
    .eq("is_published", true)
    .maybeSingle();
  const row = data as PublicationRecordRow | null;
  if (!row) return null;
  return {
    recordType,
    recordId: row.id,
    slug: row.slug,
    title: row.title,
    author: row.author_names ?? "Unknown",
    year: row.publication_date ? String(row.publication_date).slice(0, 4) : null,
    url: articlePath(row.slug),
  };
}

/**
 * The published record whose title the words name, searched across all three
 * collections. Books first — the largest collection, and the one a bare title
 * usually means.
 *
 * The database is asked with the words in order (`%research%design%`), which
 * tolerates a dropped comma or article, and every candidate is then confirmed
 * on normalized text so a single shared word cannot claim a match. Returns
 * null rather than a best guess: a comparison built on the wrong document is
 * worse than one that says it could not find it.
 */
export async function findRecordByTitle(rawTitle: string): Promise<ResolvedRecord | null> {
  const clean = sanitizeFilterTerm(rawTitle);
  const normalized = normalizeSearchText(clean);
  if (normalized.length < 3) return null;
  // Words in order, with and without an edition marker; the rows are then
  // ranked exact > normalized > edition > prefix > fuzzy by lib/ai/entity.ts,
  // so the most-downloaded row that merely CONTAINS the words can no longer
  // claim a title that another row matches exactly.
  const patterns = [...new Set([orderedWordsPattern(clean), orderedWordsPattern(titleWithoutEdition(clean))].filter((p): p is string => Boolean(p)))];
  if (!patterns.length) return null;
  const titleFilter = patterns.map((p) => `title.ilike.${p}`).join(",");
  const db = createServiceClient();

  const { data: books } = await db
    .from("books")
    .select("id, slug, title, published_at, download_count, authors(name)")
    .eq("is_published", true)
    .or(titleFilter)
    .order("download_count", { ascending: false })
    .limit(10);
  // 0151, and this is the SECOND door: resolveRecord() refuses a restricted
  // book by slug, but the router falls back to this when a slug does not
  // resolve — so without the same rule here, naming a withdrawn book by its
  // TITLE would still scope a "summarise this" or a page lookup onto it.
  // Same fail-closed reading: an unknown set admits no book.
  const restrictedTitles = await getRestrictedBookIds();
  const candidateBooks = dropRestrictedRows(
    ((books ?? []) as unknown as (BookRecordRow & { download_count?: number })[]).map((b) => ({
      ...b,
      record_type: "book",
      record_id: b.id,
    })),
    restrictedTitles,
  );
  const bookPick = resolveTitle(
    candidateBooks.map((b) => ({
      row: b, title: b.title, author: b.authors?.name ?? null, popularity: Number(b.download_count ?? 0),
    })),
    clean,
  );
  const book = bookPick?.item.row;
  if (book) {
    return {
      recordType: "book",
      recordId: book.id,
      slug: book.slug,
      title: book.title,
      author: book.authors?.name ?? "Unknown",
      year: book.published_at ? String(book.published_at).slice(0, 4) : null,
      url: `/books/${book.slug}`,
    };
  }

  const { data: theses } = await db
    .from("research_reports")
    .select("id, slug, title, author_names, academic_year, published_at")
    .eq("is_published", true)
    .or(titleFilter)
    .limit(10);
  const thesis = resolveTitle(
    ((theses ?? []) as unknown as ThesisRecordRow[]).map((r) => ({ row: r, title: r.title, author: r.author_names })),
    clean,
  )?.item.row;
  if (thesis) {
    const ref = thesis.slug ?? thesis.id;
    return {
      recordType: "research",
      recordId: thesis.id,
      slug: ref,
      title: thesis.title,
      author: thesis.author_names ?? "Unknown",
      year: thesis.academic_year ?? null,
      url: `/theses/${ref}`,
    };
  }

  const { data: publications } = await db
    .from("publications_with_stats")
    .select("id, slug, title, author_names, publication_date")
    .eq("is_published", true)
    .or(titleFilter)
    .limit(10);
  const publication = resolveTitle(
    ((publications ?? []) as unknown as PublicationRecordRow[]).map((p) => ({ row: p, title: p.title, author: p.author_names })),
    clean,
  )?.item.row;
  if (!publication) return null;
  return {
    recordType: "publication",
    recordId: publication.id,
    slug: publication.slug,
    title: publication.title,
    author: publication.author_names ?? "Unknown",
    year: publication.publication_date ? String(publication.publication_date).slice(0, 4) : null,
    url: articlePath(publication.slug),
  };
}

/** Parent metadata for page rows, published-checked. One query per type. */
async function hydratePages(
  db: Db,
  rows: PageRow[],
  query: string,
  terms: readonly string[] = [],
  signals?: ReadonlyMap<string, EvidenceSignals>,
  /**
   * Chars of the page's OWN text to keep, instead of a window centred on a
   * matched term. 0 keeps the window.
   *
   * A page LOOKUP has no term to centre on — "what is on page 87" names none —
   * and a 150-character snippet of a page the reader asked for whole is not an
   * answer to it.
   */
  wholePage = 0,
): Promise<RetrievedEvidence[]> {
  const idsByType = new Map<EvidenceRecordType, string[]>();
  for (const r of rows) {
    const type = r.record_type as EvidenceRecordType;
    if (!RECORD_TABLE[type]) continue;
    idsByType.set(type, [...(idsByType.get(type) ?? []), r.record_id]);
  }

  const meta = new Map<string, { title: string; author: string; ref: string }>();
  await Promise.all(
    [...idsByType.entries()].map(async ([type, ids]) => {
      const select =
        type === "book"
          ? "id, slug, title, authors(name)"
          : type === "research"
            ? "id, slug, title, author_names"
            : "id, slug, title, author_names";
      const { data } = await db
        .from(RECORD_TABLE[type])
        .select(select)
        .in("id", [...new Set(ids)])
        .eq("is_published", true);
      for (const row of (data ?? []) as unknown as ParentMetaRow[]) {
        meta.set(`${type}:${row.id}`, {
          title: row.title,
          author: row.authors?.name ?? row.author_names ?? "Unknown",
          ref: row.slug ?? row.id,
        });
      }
    }),
  );

  const out: RetrievedEvidence[] = [];
  for (const r of rows) {
    const type = r.record_type as EvidenceRecordType;
    const info = meta.get(`${type}:${r.record_id}`);
    if (!info) continue; // unpublished or missing parent — never citable
    const content = String(r.content ?? "");
    const lower = content.toLowerCase();
    const focus = lower.includes(query.toLowerCase())
      ? query
      : (terms.find((t) => lower.includes(t)) ?? query);
    out.push({
      recordType: type,
      recordId: r.record_id,
      matchType: "pdf_exact",
      title: info.title,
      author: info.author,
      url: urlFor(type, info.ref),
      page: Number(r.page_no) || 1,
      text: wholePage ? content.slice(0, wholePage) : makeSnippet(content, focus, PASSAGE_CHARS / 2),
      excerpt: makeSnippet(content, wholePage ? "" : focus, EXCERPT_RADIUS),
      similarity: 1,
      score: 0,
      signals: signals?.get(`${type}:${r.record_id}:${r.page_no}`),
    });
  }
  return out;
}

/** Rows the locate step may return before the strongest candidates are read in full. */
const LOCATE_LIMIT = 600;
/** Pages whose full text is read and scored, as a multiple of the candidate count. */
const READ_FACTOR = 2;
/** Records that share the read budget on an unscoped question. */
const READ_RECORDS = 6;

type LocateRow = { record_type: string; record_id: string; page_no: number };

/**
 * Pages that carry the topic — located, then read, then scored.
 *
 * This is the leg the AI path never had: `book_pages` was searched only by
 * /api/search/native, so a question quoting a phrase printed on page 24 could
 * be answered "I found no evidence" while the search box found it instantly.
 * Scoped queries filter in SQL, not afterwards.
 *
 * TWO PHASES, and the split is the fix for two measured defects
 * (docs/AI_BRAIN_2_AUDIT.md §4):
 *
 *   1. LOCATE — ids only, no text — every page that contains the phrase, and
 *      every page that contains ALL of the topic's required terms. The old
 *      single query fetched 108 rows WITH text and no ORDER BY, so for a term
 *      on thousands of pages the pool was whichever rows Postgres reached
 *      first; and it admitted any page carrying a majority of the terms, which
 *      is how "byzantine fault tolerance" was answered from a page containing
 *      "fault" and "tolerance". Requiring every term of a short topic
 *      (`requiredTerms`) is applied in SQL, before a byte of text moves.
 *   2. READ — the text of the strongest candidates only. Records are ranked
 *      by how many of their pages matched (their DENSITY as a source — a book
 *      with a chapter on validity outranks one with a footnote), the read
 *      budget is shared across the top records so one book cannot spend it
 *      all, and the pages read are scored by `lexicalScore` plus a definition
 *      signal for definition questions.
 *
 * Every signal that decided the order travels on the evidence (`signals`) so
 * the request trace can say why a page ranked.
 */
/** What the lexical leg found, and how much of the corpus's furniture it refused. */
interface LexicalResult {
  evidence: RetrievedEvidence[];
  /** Pages read, matched, and then dropped as a book's furniture (page-quality.ts). */
  furnitureDropped: number;
}

const NO_LEXICAL: LexicalResult = { evidence: [], furnitureDropped: 0 };

async function lexicalPages(
  db: Db,
  query: string,
  scope: EvidenceScope | undefined,
  limit: number,
  frame?: QueryFrame,
  /**
   * A corrected reading of the same question (lib/ai/spellcheck.ts), when the
   * reader's spelling did not match the corpus. It is ADDED to what is looked
   * for, never substituted: "validty" still gets its own `ilike`, which costs
   * one clause that matches nothing and keeps the reader's question in the
   * query that answers it.
   */
  correction?: QueryCorrection | null,
): Promise<LexicalResult> {
  const q = sanitizeFilterTerm(query);
  if (q.length < 3) return NO_LEXICAL;
  const terms = queryTerms(q);
  const required = requiredTerms(terms);
  const phrase = q.toLowerCase();
  // Every reading of the question worth looking for, minus the reader's own
  // (which `q` already covers). Each costs one more clause in the locate step
  // and nothing at all when it matches nothing.
  const readings = correction
    ? queryReadings(correction)
        .map((r) => sanitizeFilterTerm(r))
        .filter((r) => r && r.toLowerCase() !== q.toLowerCase())
    : [];
  const altTerms = [...new Set(readings.flatMap((r) => queryTerms(r)))];

  const scoped = <T extends { eq: (c: string, v: string) => T }>(r: T): T =>
    scope ? r.eq("record_type", scope.recordType).eq("record_id", scope.recordId) : r;
  const locate = (clause: string) =>
    scoped(db.from("book_pages").select("record_type, record_id, page_no").or(clause)).limit(LOCATE_LIMIT);

  const conjunctionFor = (req: readonly string[], whole: string): string | null =>
    req.length >= 2
      ? `and(${req.map((t) => `content.ilike.%${t}%`).join(",")})`
      : req.length === 1 && req[0] !== whole
        ? `content.ilike.%${req[0]}%`
        : null;

  const phraseClause = [q, ...readings].map((r) => `content.ilike.%${r}%`).join(",");
  // An OR of ANDs: pages carrying all the reader's terms, OR all the terms of
  // any corrected reading. PostgREST reads `or(and(a,b),and(c,d))` from this.
  const conjunction =
    [
      conjunctionFor(required, phrase),
      ...readings.map((r) => conjunctionFor(requiredTerms(queryTerms(r)), r.toLowerCase())),
    ]
      .filter(Boolean)
      .filter((c, i, all) => all.indexOf(c) === i)
      .join(",") || null;

  try {
    const [byPhrase, byTerms] = await Promise.all([
      locate(phraseClause),
      conjunction ? locate(conjunction) : Promise.resolve({ data: [] as LocateRow[], error: null }),
    ]);
    if (byPhrase.error) console.error("[ai/retrieval] lexical locate:", byPhrase.error.message);
    if (byTerms.error) console.error("[ai/retrieval] lexical locate (terms):", byTerms.error.message);

    // ── 0151: catalogue-only books contribute no evidence ────────────────
    //
    // Applied HERE, on the located page ids, rather than on the passages at
    // the end: this is before the text of those pages is fetched and before
    // the density map is built, so a restricted book neither reaches the
    // model nor influences which other records rank above it.
    //
    // Fail-closed — an unknown set drops every book row (theses and
    // publications are untouched; 0151 is a policy on `books`).
    const restricted = await getRestrictedBookIds();
    const locatedByPhrase = dropRestrictedRows((byPhrase.data ?? []) as LocateRow[], restricted);
    const locatedByTerms = dropRestrictedRows((byTerms.data ?? []) as LocateRow[], restricted);

    const recordOf = (r: LocateRow) => `${r.record_type}:${r.record_id}`;
    const pageOf = (r: LocateRow) => `${recordOf(r)}:${r.page_no}`;
    const density = new Map<string, number>();
    const pages = new Map<string, { row: LocateRow; phrase: boolean }>();
    for (const r of locatedByPhrase) {
      if (pages.has(pageOf(r))) continue;
      pages.set(pageOf(r), { row: r, phrase: true });
      density.set(recordOf(r), (density.get(recordOf(r)) ?? 0) + 1);
    }
    for (const r of locatedByTerms) {
      if (pages.has(pageOf(r))) continue;
      pages.set(pageOf(r), { row: r, phrase: false });
      density.set(recordOf(r), (density.get(recordOf(r)) ?? 0) + 0.5);
    }
    if (pages.size === 0) return NO_LEXICAL;

    // Which pages to READ: records by density, phrase pages first within a
    // record, then by page number (a definition tends to precede its use).
    const readLimit = limit * READ_FACTOR;
    const perRecord = scope ? readLimit : Math.max(3, Math.ceil(readLimit / READ_RECORDS));
    const byRecord = new Map<string, { row: LocateRow; phrase: boolean }[]>();
    for (const p of pages.values()) {
      const key = recordOf(p.row);
      byRecord.set(key, [...(byRecord.get(key) ?? []), p]);
    }
    const recordsByDensity = [...byRecord.keys()].sort((a, b) => (density.get(b) ?? 0) - (density.get(a) ?? 0) || a.localeCompare(b));
    const chosen: LocateRow[] = [];
    for (const key of recordsByDensity) {
      if (chosen.length >= readLimit) break;
      const list = (byRecord.get(key) ?? [])
        .sort((a, b) => Number(b.phrase) - Number(a.phrase) || a.row.page_no - b.row.page_no)
        .slice(0, Math.min(perRecord, readLimit - chosen.length));
      chosen.push(...list.map((p) => p.row));
    }

    const groups = new Map<string, LocateRow[]>();
    for (const r of chosen) groups.set(recordOf(r), [...(groups.get(recordOf(r)) ?? []), r]);
    const readFilter = [...groups.values()]
      .map((rows) => `and(record_type.eq.${rows[0].record_type},record_id.eq.${rows[0].record_id},page_no.in.(${rows.map((r) => r.page_no).join(",")}))`)
      .join(",");
    const { data, error } = await db
      .from("book_pages")
      .select("record_type, record_id, page_no, content")
      .or(readFilter)
      .limit(readLimit);
    if (error || !data?.length) {
      if (error) console.error("[ai/retrieval] lexical read:", error.message);
      return NO_LEXICAL;
    }

    const definitional = frame === "definition" || frame === "explanation";
    const floor = minLexicalScore(terms);
    const signals = new Map<string, EvidenceSignals>();
    // A table of contents names EVERY topic in its book, so it out-matches
    // every real page on term count while carrying no claim a reader could be
    // told. Measured (docs/AI-BRAIN-2-1-EVALUATION-AUDIT.md §4): of the eight
    // `multi_document` retrieval misses, eight were the right document at a
    // contents page and none was the wrong document. The check is structural
    // (lib/ai/page-quality.ts) — it reads sentence density and locator
    // density, never the subject — and it runs HERE, after the read, because
    // it needs the text. The row stays in `book_pages`: a reader searching
    // for a phrase printed in a contents page should still find it there.
    const read = (data as unknown as PageRow[])
      .map((row) => {
        const content = row.content ?? "";
        // A page answering the corrected reading contains "validity", not
        // "validty", so it must be SCORED against that reading too or the
        // lexical floor drops the very page the correction found.
        const isDefinition =
          definitional && (definitionSignal(content, terms) || (altTerms.length > 0 && definitionSignal(content, altTerms)));
        const lexical =
          Math.max(
            lexicalScore(content, q, terms),
            ...readings.map((r) => lexicalScore(content, r, queryTerms(r))),
          ) + (isDefinition ? 3 : 0);
        const d = density.get(`${row.record_type}:${row.record_id}`) ?? 0;
        return { row, lexical, isDefinition, density: d, substantive: assessPageText(content).substantive };
      })
      .filter((r) => r.lexical >= floor);
    // Counted, not merely discarded: a retrieval that silently refuses half of
    // what it read is a thing an operator must be able to see, and the count
    // is the only way a regression in the filter is visible from a trace.
    const furnitureDropped = read.filter((r) => !r.substantive).length;
    const scored = read
      .filter((r) => r.substantive)
      .sort((a, b) => b.lexical - a.lexical || b.density - a.density || a.row.page_no - b.row.page_no)
      .slice(0, limit);
    if (scored.length === 0) return { evidence: [], furnitureDropped };
    for (const r of scored) {
      signals.set(`${r.row.record_type}:${r.row.record_id}:${r.row.page_no}`, {
        lexical: r.lexical,
        density: r.density,
        definition: r.isDefinition,
      });
    }

    // Centre each snippet on a term the page actually contains, so the reader
    // sees why it was cited rather than the top of the page.
    return {
      evidence: await hydratePages(db, scored.map((r) => r.row), q, [...terms, ...altTerms], signals),
      furnitureDropped,
    };
  } catch (err) {
    console.error("[ai/retrieval] lexical pages:", err instanceof Error ? err.message : err);
    return NO_LEXICAL;
  }
}

/** What a page lookup found, and what it could not. */
export interface PageLookupOutcome {
  target: PageTarget;
  /** Pages the reader named that carry extracted text. */
  found: number[];
  /** Pages the reader named that do not. */
  missing: number[];
  /** Highest page number this document has extracted text for, or null. */
  lastIndexedPage: number | null;
}

/**
 * The pages the reader NAMED, fetched by number.
 *
 * A page reference is identity — "page 294 of X" designates one row, and a
 * page that merely reads like it is the wrong answer, not a worse one. So this
 * is the ISBN rule from the ingestion gate applied to retrieval: resolve it
 * exactly, or report that it could not be resolved. Nothing here ranks,
 * scores, embeds or filters; in particular the page-quality filter is NOT
 * applied, because when a reader asks what is on page 5 and page 5 is a table
 * of contents, the table of contents is the honest answer.
 *
 * `missing` is the part that makes the refusal truthful. A document can be
 * indexed and still have no row for page 294 — the PDF is shorter than the
 * printed book, or extraction skipped an image-only page — and the difference
 * between "that page has no text we can read" and "we have never read this
 * document" is the difference between two different things to tell a reader.
 */
async function fetchNamedPages(
  db: Db,
  scope: EvidenceScope,
  target: PageTarget,
): Promise<{ evidence: RetrievedEvidence[]; lookup: PageLookupOutcome; dbQueries: number }> {
  const wanted = pagesOf(target);
  const { data, error } = await db
    .from("book_pages")
    .select("record_type, record_id, page_no, content")
    .eq("record_type", scope.recordType)
    .eq("record_id", scope.recordId)
    .in("page_no", wanted)
    .order("page_no", { ascending: true });
  let dbQueries = 1;
  if (error) console.error("[ai/retrieval] page lookup:", error.message);

  const rows = ((data ?? []) as unknown as PageRow[]).filter((r) => String(r.content ?? "").trim().length > 0);
  const found = rows.map((r) => Number(r.page_no));
  const foundSet = new Set(found);
  const missing = wanted.filter((p) => !foundSet.has(p));

  // Only asked when something is missing, and only to tell the reader WHICH
  // kind of missing it is. A complete hit costs one query.
  let lastIndexedPage: number | null = null;
  if (missing.length) {
    const { data: last } = await db
      .from("book_pages")
      .select("page_no")
      .eq("record_type", scope.recordType)
      .eq("record_id", scope.recordId)
      .order("page_no", { ascending: false })
      .limit(1);
    dbQueries++;
    const row = (last ?? [])[0] as { page_no: number } | undefined;
    lastIndexedPage = row ? Number(row.page_no) : null;
  }

  const perPage = rows.length ? Math.max(400, Math.floor(PAGE_LOOKUP_CHARS / rows.length)) : 0;
  const evidence = rows.length ? await hydratePages(db, rows, "", [], undefined, perPage) : [];
  // Page order, always: the reader asked for a run of pages, and a run read
  // out of order is not the passage they named.
  evidence.sort((a, b) => a.page - b.page);
  for (const e of evidence) e.signals = { ...e.signals, pageNamed: true };
  return { evidence, lookup: { target, found, missing, lastIndexedPage }, dbQueries };
}

/**
 * Pages spread through one document, for a summary with nothing to search on.
 *
 * "Summarize this book" contains no topic to retrieve: searching page text for
 * the word "summarize" finds the pages that happen to use it, which is worse
 * than useless. A summary instead needs a sample OF the document — real pages,
 * evenly spaced, so the model condenses what the book actually says and every
 * claim still carries a page a reader can open.
 *
 * Page numbers are read first and the text of only the chosen pages is
 * fetched: a 300-page book must not send 300 pages of text over the wire to
 * pick five.
 */
async function samplePages(
  db: Db,
  scope: EvidenceScope,
  limit: number,
): Promise<RetrievedEvidence[]> {
  const { data: numbers, error } = await db
    .from("book_pages")
    .select("page_no")
    .eq("record_type", scope.recordType)
    .eq("record_id", scope.recordId)
    .order("page_no", { ascending: true })
    .limit(2_000);
  if (error || !numbers?.length) return [];

  // Front matter (title page, copyright, contents) summarises nothing.
  const all = (numbers as { page_no: number }[]).map((r) => r.page_no);
  const body = all.filter((p) => p > 4);
  const pages = body.length >= limit ? body : all;
  const step = pages.length / limit;
  const picked = [
    ...new Set(Array.from({ length: limit }, (_, i) => pages[Math.min(pages.length - 1, Math.floor(i * step))])),
  ];

  const { data } = await db
    .from("book_pages")
    .select("record_type, record_id, page_no, content")
    .eq("record_type", scope.recordType)
    .eq("record_id", scope.recordId)
    .in("page_no", picked);
  if (!data?.length) return [];
  return hydratePages(db, data as unknown as PageRow[], "");
}

/** Chunks nearest the query vector, corpus-wide or inside one record. */
async function semanticChunks(
  db: Db,
  vec: number[],
  scope: EvidenceScope | undefined,
  limit: number,
): Promise<RetrievedEvidence[]> {
  // 0151. Two uses, and they are not the same thing: the RPC parameter keeps
  // withdrawn books out of the ANN CANDIDATE set (so they cannot crowd out
  // passages the reader may see — they are exactly the well-written
  // textbooks that match a query best), while the filter below is what makes
  // the boundary CORRECT, including when the set could not be read at all.
  //
  // A scoped search needs no parameter: resolveRecord() has already refused
  // to resolve a restricted book, so `scope` can never name one.
  const restricted = await getRestrictedBookIds();
  const rpc = scope
    ? db.rpc("match_record_chunks", {
        query_embedding: vec,
        p_record_type: scope.recordType,
        p_record_id: scope.recordId,
        match_count: limit,
        min_similarity: CHUNK_MIN_SIMILARITY,
      })
    : db.rpc("match_book_chunks", {
        query_embedding: vec,
        match_count: limit,
        min_similarity: CHUNK_MIN_SIMILARITY,
        p_exclude_ids: restrictedIdList(restricted),
      });

  const { data, error } = await rpc;
  if (error) {
    // A database without 0135 (or without chunks) lands here; the lexical leg
    // still carries the answer.
    console.error("[ai/retrieval] semantic chunks:", error.message);
    return [];
  }
  const out: RetrievedEvidence[] = [];
  // ChunkRow names the record type `source`, so it is re-shaped for the one
  // predicate rather than a second copy of the rule being written here.
  const allowed = dropRestrictedRows(
    ((data ?? []) as ChunkRow[]).map((r) => ({ ...r, record_type: r.source })),
    restricted,
  );
  for (const r of allowed) {
    const type = r.source as EvidenceRecordType;
    if (!RECORD_TABLE[type]) continue;
    out.push({
      recordType: type,
      recordId: r.record_id,
      matchType: "semantic",
      title: r.title,
      author: r.author ?? "Unknown",
      url: urlFor(type, r.ref),
      page: Number(r.page_no) || 1,
      text: String(r.content ?? "").slice(0, PASSAGE_CHARS),
      similarity: Number(r.similarity ?? 0),
      score: 0,
      signals: { semantic: Number(r.similarity ?? 0) },
    });
  }
  return out;
}

export interface RetrieveEvidenceInput {
  query: string;
  mode: RetrievalMode;
  /** Restrict retrieval to one record. Applied in SQL, never after the fact. */
  scope?: EvidenceScope;
  /** Overrides the mode's evidence cap. */
  limit?: number;
  /**
   * The question's frame (lib/ai/query.ts). A definition question ranks the
   * page that DEFINES the term above one that mentions it.
   */
  frame?: QueryFrame;
  /**
   * The page or page range the reader named (lib/ai/page-target.ts). Honoured
   * only with a `scope`: "page 294" means nothing without a document, and
   * fetching page 294 of an arbitrary book would be a confident wrong answer.
   */
  pageTarget?: PageTarget;
  /**
   * Return each leg's candidate pool alongside the chosen evidence, and skip
   * the cache so the pools describe this call.
   *
   * For the retrieval benchmark ONLY. "Recall@5 = 84%" cannot say whether a
   * miss was never retrieved, retrieved and out-ranked, or retrieved and
   * evicted by the per-record cap — and those three have three different
   * fixes. The pools are what make that difference observable
   * (lib/ai/failure-class.ts). No request path sets this; the flag adds no
   * work when it is off.
   */
  debug?: boolean;
}

/** One retrieved passage, reduced to what a failure classifier compares on. */
export interface EvidencePoolRef {
  recordType: string;
  recordId: string;
  page: number;
}

/** Each stage's output, in stage order. Present only for a `debug` call. */
export interface EvidencePools {
  lexical: EvidencePoolRef[];
  semantic: EvidencePoolRef[];
  /** Fused and ranked, before diversity — the input to the final selection. */
  fused: EvidencePoolRef[];
}

export interface EvidenceOutcome extends RetrievalOutcome {
  evidence: RetrievedEvidence[];
  /** What the spell-check made of the question, when it made anything. */
  correction?: QueryCorrection;
  /** Rows the two legs produced before fusion and diversity. */
  candidateCount: number;
  /** False when the resource has no embedded chunks — an honest "exact only". */
  semanticAvailable: boolean;
  /** Set only when `debug` was requested. */
  pools?: EvidencePools;
  /** Present when the question named a page — which of them were found. */
  pageLookup?: PageLookupOutcome;
}

function emptyEvidence(): EvidenceOutcome {
  return { ...EMPTY_RETRIEVAL, evidence: [], candidateCount: 0, semanticAvailable: false };
}

const poolRef = (e: RetrievedEvidence): EvidencePoolRef => ({
  recordType: e.recordType,
  recordId: e.recordId,
  page: e.page,
});

function evidenceToResults(evidence: readonly RetrievedEvidence[]): SearchResult[] {
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  for (const e of evidence) {
    if (seen.has(e.url)) continue;
    seen.add(e.url);
    out.push({
      slug: e.url.split("/").pop() ?? "",
      title: e.title,
      author: e.author,
      coverUrl: null,
      url: e.url,
      type: KIND_FOR[e.recordType] ?? "book",
    });
  }
  return out;
}

/**
 * Hybrid evidence retrieval — the one entry point for grounded answers.
 *
 *   query (+ scope) → lexical pages ∥ semantic chunks → fuse → diversify
 *
 * The two legs run in parallel and are fused by reciprocal rank, so neither
 * can starve the other, and a page both agree on leads. Diversity is
 * directional: a scoped question keeps several pages of one document, an
 * unscoped one prefers several documents (see lib/ai/evidence.ts).
 *
 * The semantic leg is SKIPPED, not merely allowed to fail, when readiness says
 * the record has no embedded chunks — an embedding call that can only return
 * nothing is pure cost, and the caller needs to know the difference between
 * "no evidence" and "never indexed".
 */
export async function retrieveEvidence(input: RetrieveEvidenceInput): Promise<EvidenceOutcome> {
  const started = Date.now();
  const out = emptyEvidence();
  const query = sanitizeFilterTerm(input.query);
  const limits = EVIDENCE_LIMITS[input.mode];
  const limit = input.limit ?? limits.evidence;
  if (!query || limit <= 0) {
    out.retrievalMs = Date.now() - started;
    return out;
  }

  const scope = input.scope;

  // ── A named page is fetched, never searched ─────────────────────────────────
  // Before every other leg, and bypassing all of them: the reader designated
  // rows, so there is nothing to rank and nothing a similar page could add.
  // Requires a scope — see `pageTarget` on the input type.
  if (input.pageTarget && scope) {
    const db = createServiceClient();
    const { evidence, lookup, dbQueries } = await fetchNamedPages(db, scope, input.pageTarget);
    // A long run is sampled across its span rather than truncated at its
    // start, so a summary of pp. 175–185 sees the end of the section too.
    const chosen = evidence.length > limit ? spreadPages(evidence, limit).sort((a, b) => a.page - b.page) : evidence;
    out.evidence = chosen;
    out.passages = chosen;
    out.results = evidenceToResults(chosen);
    out.candidateCount = evidence.length;
    out.semanticAvailable = false;
    out.pageLookup = lookup;
    out.dbQueries = dbQueries;
    out.fallback = "keyword";
    out.retrievalMs = Date.now() - started;
    return out;
  }

  const readiness = scope ? await getResourceReadiness(scope.recordType, scope.recordId) : null;
  const semanticAllowed = readiness ? readiness.semanticReady : embeddingsConfigured();

  // What the reader probably meant, when the corpus has never seen a word they
  // wrote (lib/ai/spellcheck.ts). A map lookup and a bounded scan over a
  // precomputed vocabulary — no query, no model call, no round-trip. Only a
  // HIGH-confidence correction reaches the embedder; the lexical leg takes
  // both readings whatever the band, because a wrong extra `ilike` matches
  // nothing while a wrong embedding retrieves a different subject and looks
  // exactly like a right one.
  const correction = correctQuery(query, corpusVocabulary());
  const corrected = correction.correctedQuery !== correction.originalQuery;
  const embedText = corrected ? correction.correctedQuery : query;

  const key = cacheKey([
    "evidence",
    input.mode,
    scope?.recordType,
    scope?.recordId,
    normalizeQuery(query),
    // A change to the vocabulary changes the answer to the same question, so
    // a cached entry keyed only on the question would outlive its reasoning.
    corrected ? normalizeQuery(correction.correctedQuery) : "",
    limit,
    input.frame,
  ]);

  const compute = async () => {
    const db = createServiceClient();
    const [lexicalResult, embedding] = await Promise.all([
      lexicalPages(db, query, scope, limits.candidates, input.frame, correction),
      semanticAllowed ? embedQuery(embedText) : Promise.resolve({ vector: null, ms: 0, cacheHit: false }),
    ]);
    const lexical = lexicalResult.evidence;
    let semantic: RetrievedEvidence[] = [];
    let dbQueries = 1;
    if (embedding.vector) {
      semantic = await semanticChunks(db, embedding.vector, scope, limits.candidates);
      dbQueries += 1;
    }

    // Fuse → boost → fold adjacent pages into one passage → drop near-duplicate
    // text, so the slots diversity hands out go to DIFFERENT evidence.
    const fused = dropNearDuplicates(mergeAdjacentPages(applyEvidenceBoosts(fuseEvidence([lexical, semantic]))));
    // A summary request usually names no topic to retrieve on, so when the
    // legs come back empty the document itself is sampled. Only for a scoped
    // summary: sampling the whole library would summarise nothing.
    const sampled =
      input.mode === "summary" && scope && fused.length === 0
        ? await samplePages(db, scope, limit)
        : [];
    const pool = fused.length ? fused : sampled;
    const evidence =
      input.mode === "summary"
        ? spreadPages(pool, limit)
        : diversify(pool, { limit, perResource: limits.perResource });

    return {
      evidence,
      candidateCount: lexical.length + semantic.length + sampled.length,
      furnitureDropped: lexicalResult.furnitureDropped,
      dbQueries,
      embeddingMs: embedding.ms,
      semanticAvailable: semanticAllowed && Boolean(embedding.vector),
      fallback: !semanticAllowed && lexical.length > 0 ? ("keyword" as const) : undefined,
      pools: input.debug
        ? {
            lexical: lexical.map(poolRef),
            semantic: semantic.map(poolRef),
            fused: pool.map(poolRef),
          }
        : undefined,
    };
  };

  // A debug call must describe ITS OWN retrieval, so it neither reads nor
  // writes the shared cache: a cached entry carries no pools, and storing one
  // would hand a request path a payload it never asked for.
  const { value, hit } = input.debug
    ? { value: await compute(), hit: false }
    : await cached<Awaited<ReturnType<typeof compute>>>("retrieval", key, compute);

  out.evidence = value.evidence;
  out.passages = value.evidence;
  out.results = evidenceToResults(value.evidence);
  out.candidateCount = value.candidateCount;
  out.semanticAvailable = value.semanticAvailable;
  out.dbQueries = hit ? 0 : value.dbQueries;
  out.embeddingMs = hit ? 0 : value.embeddingMs;
  out.cacheHit = hit;
  out.fallback = hit ? "cache" : value.fallback;
  out.pools = value.pools;
  // Attached whatever the band and whatever the outcome: an operator asking
  // "why did this refuse?" needs to see what the spell-check considered, not
  // only what it applied.
  if (correction.corrections.length) out.correction = correction;
  out.furnitureDropped = value.furnitureDropped;
  out.retrievalMs = Date.now() - started;
  return out;
}

/** Contents pages sit in the opening pages; 40 covers the longest front matter seen here. */
const OUTLINE_SCAN_PAGES = 40;
/** A contents list rarely runs past three pages. */
const OUTLINE_PAGES = 3;

/**
 * The document's own contents pages, for "which chapter covers X?".
 *
 * Every other path refuses these pages (lib/ai/page-quality.ts), because a
 * contents page names every topic and claims nothing. Here it is the answer.
 * The ordinary scoped evidence comes along behind it, so a book whose contents
 * page was never extracted is still answered from the pages that discuss the
 * topic rather than refused.
 */
export async function retrieveOutline(
  query: string,
  scope: EvidenceScope,
  frame?: QueryFrame,
): Promise<EvidenceOutcome> {
  const started = Date.now();
  const db = createServiceClient();
  const [{ data, error }, body] = await Promise.all([
    db
      .from("book_pages")
      .select("record_type, record_id, page_no, content")
      .eq("record_type", scope.recordType)
      .eq("record_id", scope.recordId)
      .order("page_no", { ascending: true })
      .limit(OUTLINE_SCAN_PAGES),
    retrieveEvidence({ query, mode: "scoped", scope, frame, limit: 2 }),
  ]);
  if (error) console.error("[ai/retrieval] outline:", error.message);
  const contents = ((data ?? []) as unknown as PageRow[])
    .filter((row) => isContentsPage(String(row.content ?? "")))
    .slice(0, OUTLINE_PAGES);
  if (!contents.length) return body;

  const outline = await hydratePages(db, contents, "", [], undefined, PAGE_LOOKUP_CHARS);
  const seen = new Set(outline.map((e) => e.page));
  const evidence = [...outline, ...body.evidence.filter((e) => !seen.has(e.page))];
  return {
    ...body,
    evidence,
    passages: evidence,
    results: evidenceToResults(evidence),
    candidateCount: body.candidateCount + outline.length,
    dbQueries: body.dbQueries + 2,
    retrievalMs: Date.now() - started,
  };
}

/**
 * Evidence for a comparison: each document retrieved inside its own scope,
 * then balanced so neither side can crowd the other out of the prompt.
 */
export async function retrieveComparison(
  query: string,
  records: readonly ResolvedRecord[],
): Promise<EvidenceOutcome> {
  const started = Date.now();
  const out = emptyEvidence();
  if (records.length === 0) {
    out.retrievalMs = Date.now() - started;
    return out;
  }

  const limits = EVIDENCE_LIMITS.multi_document;
  const perDocument = await Promise.all(
    records.map((record) =>
      retrieveEvidence({
        query,
        mode: "multi_document",
        scope: { recordType: record.recordType, recordId: record.recordId },
        limit: limits.perResource,
      }),
    ),
  );

  out.evidence = balanceByDocument(
    records.map((record, i) => ({ label: record.title, evidence: perDocument[i].evidence })),
    limits,
  );
  out.passages = out.evidence;
  out.results = records.map((record) => ({
    slug: record.slug,
    title: record.title,
    author: record.author,
    coverUrl: null,
    url: record.url,
    type: KIND_FOR[record.recordType] ?? "book",
  }));
  out.works = records.map((record) => ({
    title: record.title,
    author: record.author,
    year: record.year ?? undefined,
  }));
  out.candidateCount = perDocument.reduce((sum, r) => sum + r.candidateCount, 0);
  out.semanticAvailable = perDocument.some((r) => r.semanticAvailable);
  out.dbQueries = perDocument.reduce((sum, r) => sum + r.dbQueries, 0);
  out.embeddingMs = perDocument.reduce((sum, r) => sum + r.embeddingMs, 0);
  out.cacheHit = perDocument.every((r) => r.cacheHit);
  out.retrievalMs = Date.now() - started;
  return out;
}

// ── Directory hubs (zero-LLM path) ────────────────────────────────────────────
// Author and subject questions resolve against the same fetchers the public
// /authors and /subjects pages use, so the assistant can only name a person or
// subject that has a page, and can only count what that page counts.

const HUB_KIND: Record<string, ResultKind> = {
  publication: "publication",
  thesis: "research",
  ebook: "book",
  book: "book",
  catalog: "catalog",
};

function slugOfHref(href: string): string {
  return href.split("?")[0].split("#")[0].split("/").filter(Boolean).pop() ?? href;
}

function authorWorkCard(w: AuthorWork, fallbackAuthor: string): { result: SearchResult; work: CompactWork } {
  const author = w.byline ?? fallbackAuthor;
  return {
    result: { slug: slugOfHref(w.href), title: w.title, author, coverUrl: w.coverUrl, url: w.href, type: HUB_KIND[w.type] ?? "book" },
    work: { title: w.title, author, kind: w.venue ?? undefined, summary: w.excerpt ?? undefined, year: w.year ?? undefined },
  };
}

function subjectItemCard(item: SubjectItem, subject: string): { result: SearchResult; work: CompactWork } {
  const author = item.author ?? "Unknown";
  return {
    result: { slug: slugOfHref(item.href), title: item.title, author, coverUrl: null, url: item.href, type: HUB_KIND[item.type] ?? "book" },
    work: { title: item.title, author, kind: subject, summary: item.excerpt ?? undefined },
  };
}

/**
 * The published work whose title contains the phrase, punctuation aside.
 * The database is asked with the phrase's words in order ("%research%design%
 * qualitative%"), which tolerates a missing Oxford comma; the row is then
 * confirmed on normalized text so "design" alone cannot claim a match.
 */
async function findWorkByTitle(
  db: Db,
  query: string,
): Promise<{ result: SearchResult; work: CompactWork; dbQueries: number } | null> {
  const clean = sanitizeFilterTerm(query);
  const books = await namedBookRows(db, clean);
  const book = resolveTitle(
    books.rows.map((b) => ({ row: b, title: String(b.title ?? ""), author: b.authors?.name ?? null, popularity: Number(b.download_count ?? 0) })),
    clean,
  )?.item.row;
  if (book) return { ...bookRow(book), dbQueries: 1 };

  const patterns = [...new Set([orderedWordsPattern(clean), orderedWordsPattern(titleWithoutEdition(clean))].filter((p): p is string => Boolean(p)))];
  if (!patterns.length) return null;
  const { data: theses } = await db
    .from("research_reports")
    .select("id, slug, title, cover_url, abstract, author_names, program, subject, academic_year")
    .eq("is_published", true)
    .or(patterns.map((p) => `title.ilike.${p}`).join(","))
    .limit(10);
  const thesis = resolveTitle(
    ((theses ?? []) as { title: string; author_names?: string | null }[]).map((r) => ({ row: r, title: r.title, author: r.author_names })),
    clean,
  )?.item.row;
  return thesis ? { ...thesisRow(thesis), dbQueries: 2 } : null;
}

/**
 * The person a question names, resolved through the public author directory.
 * Exact normalized name first (the same identity rule the upload gate uses),
 * then a name that contains the query. No match → the catalogue is searched
 * for the words instead, so a misread question still returns something real.
 */
export async function searchAuthors(
  rawQuery: string,
  opts: { preferTitle?: boolean } = {},
): Promise<RetrievalOutcome> {
  const started = Date.now();
  const out = emptyOutcome();
  const query = rawQuery.trim();
  if (!query) {
    out.retrievalMs = Date.now() - started;
    return out;
  }

  // "Who wrote X" names a WORK: its byline is the answer, and it is resolved
  // before the person directory is consulted, so an author whose name happens
  // to share a word with the title cannot claim the question.
  if (opts.preferTitle) {
    const titled = await findWorkByTitle(createServiceClient(), query);
    if (titled) {
      out.dbQueries = titled.dbQueries;
      out.results = [titled.result];
      out.works = [titled.work];
      out.entity = { slug: titled.result.slug, title: titled.result.title, band: "exact", via: "title" };
      out.retrievalMs = Date.now() - started;
      return out;
    }
  }

  const wanted = personNameKey(query);
  const loose = normalizeSearchText(query);
  const authors = await getListedAuthors();
  out.dbQueries = 1;

  const exact = authors.filter((a) => personNameKey(a.name) === wanted || (a.nameKm && personNameKey(a.nameKm) === wanted));
  const partial = exact.length || loose.length < 3
    ? []
    : authors.filter((a) => {
        const name = normalizeSearchText(a.name);
        const nameKm = normalizeSearchText(a.nameKm);
        return name.includes(loose) || (nameKm !== "" && nameKm.includes(loose)) || (name.includes(" ") && loose.includes(name));
      });
  const pick = [...exact, ...partial].sort((a, b) => b.workCount - a.workCount)[0];

  if (!pick) {
    // "Who wrote <title>?" names a work, not a person: answer with the work
    // whose title contains the question, and its byline. Anything else is a
    // name the directory does not hold, and the honest answer is that.
    const titled = opts.preferTitle ? null : await findWorkByTitle(createServiceClient(), query);
    out.dbQueries += titled ? titled.dbQueries : 2;
    if (titled) {
      out.results = [titled.result];
      out.works = [titled.work];
    }
    out.retrievalMs = Date.now() - started;
    return out;
  }

  const profile = await getAuthorProfile(pick.slug);
  out.dbQueries = 2;
  out.retrievalMs = Date.now() - started;
  if (!profile) return out;

  const cards = profile.works.slice(0, HUB_RESULT_LIMIT).map((w) => authorWorkCard(w, profile.name));
  out.hub = { kind: "author", name: profile.name, url: `/authors/${profile.slug}`, count: profile.works.length };
  out.results = cards.map((c) => c.result);
  out.works = cards.map((c) => c.work);
  return out;
}

/**
 * A subject by name → its hub and first resources; no name → the subject
 * index as one fact line; a name that is not a subject → a catalogue search.
 */
export async function searchSubjects(rawQuery: string): Promise<RetrievalOutcome> {
  const started = Date.now();
  const out = emptyOutcome();
  // Every subject holding a resource — NOT the sitemap's list. A hub can be
  // too thin to index and still be the right answer to "what do you have on
  // physics teaching methods"; letting an indexing policy narrow retrieval
  // would make a reader's answer depend on a crawler's budget.
  const subjects = await getSubjectsWithResources();
  out.dbQueries = 1;

  const q = normalizeSearchText(rawQuery);
  if (!q) {
    out.facts = [
      [...subjects]
        .sort((a, b) => b.counts.total - a.counts.total || a.name.localeCompare(b.name))
        .slice(0, SUBJECT_OVERVIEW_LIMIT)
        .map((s) => `${s.name} (${s.counts.total})`)
        .join(" · "),
    ].filter(Boolean);
    out.retrievalMs = Date.now() - started;
    return out;
  }

  const match =
    subjects.find((s) => normalizeSearchText(s.name) === q) ??
    subjects.find((s) => {
      const name = normalizeSearchText(s.name);
      return name.includes(q) || (name.length >= 3 && q.includes(name));
    });

  if (!match) {
    const fallback = await searchWorks(rawQuery, { keywordOnly: true });
    fallback.dbQueries += out.dbQueries;
    fallback.retrievalMs = Date.now() - started;
    return fallback;
  }

  const detail = await getSubjectDetail(match.slug);
  out.dbQueries = 2;
  out.retrievalMs = Date.now() - started;
  if (!detail) return out;

  const cards = detail.items.slice(0, HUB_RESULT_LIMIT).map((item) => subjectItemCard(item, detail.name));
  out.hub = { kind: "subject", name: detail.name, url: `/subjects/${detail.slug}`, count: detail.counts.total };
  out.results = cards.map((c) => c.result);
  out.works = cards.map((c) => c.work);
  return out;
}

// ── Learning paths (zero-LLM path) ────────────────────────────────────────────
/**
 * The published curriculum a reader's GOAL points at.
 *
 * "Where do I start with action research", "what should I read first" — a
 * question about how to LEARN something, not a request for a shelf. Production
 * holds nine published paths over 82 steps and the assistant could reach none
 * of them: `learning_path` appeared in this file only as a URL prefix and a
 * result-kind label, so a reader asking exactly the question the curriculum
 * was built to answer got a catalogue search instead.
 *
 * Deterministic and zero-LLM, like the author and subject hubs it is modelled
 * on. It reads `getPublishedPaths()` — the same fetcher `/paths` uses — so the
 * assistant can only name a path that has a public page, and can only count
 * what that page counts.
 *
 * Matching is ordered by how much of a claim it makes, and stops at the first
 * that holds: an exact title, a title/subject/tag containing the topic, then
 * the topic contained in the description. No fuzzy leg, deliberately — there
 * are nine paths, so a "near" match is a guess about a set small enough to
 * list, and listing them is the better answer.
 */
export async function searchLearningPaths(
  rawQuery: string,
  locale: AILocale,
): Promise<RetrievalOutcome> {
  const started = Date.now();
  const out = emptyOutcome();
  const { getPublishedPaths } = await import("@/app/actions/learning-paths");
  const paths = await getPublishedPaths();
  out.dbQueries = 1;
  out.retrievalMs = Date.now() - started;
  if (!paths.length) return out;

  const card = (p: (typeof paths)[number]): { result: SearchResult; work: CompactWork } => {
    const title = locale === "km" && p.title_km ? p.title_km : p.title;
    return {
      result: {
        slug: p.slug,
        title,
        author: p.audience ?? p.subject ?? "PTEC Library",
        coverUrl: coverUrlOf(p.cover_url),
        url: `/paths/${p.slug}`,
        type: "path",
      },
      work: {
        title,
        author: p.audience ?? "PTEC Library",
        kind: p.subject ?? undefined,
        summary: (locale === "km" && p.description_km ? p.description_km : p.description) ?? undefined,
      },
    };
  };

  const q = normalizeSearchText(rawQuery);
  // The topic's content words, Khmer runs included. Whole-string containment
  // cannot work here: a goal is a SENTENCE ("what should I read first to learn
  // how to teach reading") and no path title contains one, so every goal
  // matched nothing and every reader was told the curriculum covers nothing
  // exactly.
  const tokens = queryTerms(rawQuery);
  if (!q || q.length < 3) {
    // No topic to match — the whole curriculum IS the answer, in its
    // published order.
    const cards = paths.slice(0, HUB_RESULT_LIMIT).map(card);
    out.results = cards.map((c) => c.result);
    out.works = cards.map((c) => c.work);
    out.hub = { kind: "subject", name: "paths", url: "/paths", count: paths.length };
    out.retrievalMs = Date.now() - started;
    return out;
  }

  const haystacks = paths.map((p) => ({
    path: p,
    title: normalizeSearchText([p.title, p.title_km].filter(Boolean).join(" ")),
    topic: normalizeSearchText([p.subject, p.audience, ...(p.tags ?? [])].filter(Boolean).join(" ")),
    body: normalizeSearchText([p.description, p.description_km].filter(Boolean).join(" ")),
  }));
  // The ranking rule is pure and lives in lib/ai/learning-path-match.ts, where
  // a test can put it against the real nine paths. A description mention may
  // RANK a path and may never make it the answer — that distinction is what
  // stopped "learning paths for underwater welding" leading with the MoEYS
  // early-grade mathematics curriculum.
  const { ranked, leading, namedSubject } = matchLearningPaths(
    haystacks.map((h) => ({ ...h, slug: h.path.slug, position: h.path.position })),
    tokens,
    q,
  );

  // Nothing STRONG matched: say what the curriculum DOES cover rather than
  // nothing at all, and do not dress a ranked-but-weak path as the route.
  // Nine paths is a list a reader can read.
  const pool = leading
    ? ranked.map((m) => m.path.path)
    : [];
  const chosen = (pool.length ? pool : paths).slice(0, HUB_RESULT_LIMIT);
  const cards = chosen.map(card);
  out.results = cards.map((c) => c.result);
  out.works = cards.map((c) => c.work);
  // What taking the path COSTS — the title is already in the card and in the
  // sentence, so repeating it here printed it twice.
  out.facts = chosen.map((p) =>
    [
      p.stepCount ? `${p.stepCount} steps` : "",
      p.moduleCount ? `${p.moduleCount} modules` : "",
      p.difficulty ?? "",
      p.durationMinutes ? `about ${Math.round(p.durationMinutes / 60)}h` : "",
    ]
      .filter(Boolean)
      .join(" · "),
  );
  // `hub` present means "the set is the answer" — the signal both the template
  // and the trace read, so neither has to recognise a sentence. `name` says
  // WHY: a goal that named no subject ("what learning paths do you have") is
  // asking for the list, and telling that reader "no path covers that exactly"
  // answers a question they did not ask.
  out.hub = leading
    ? undefined
    : { kind: "subject", name: namedSubject ? "paths" : "paths-all", url: "/paths", count: paths.length };
  // `entity` is the path that LEADS, in the same sense a resolved book title
  // is: the one thing the question asked for. Absent when nothing led.
  if (leading) {
    out.entity = { slug: leading.slug, title: out.results[0]?.title ?? leading.slug, band: "exact", via: "title" };
  }
  out.retrievalMs = Date.now() - started;
  return out;
}

// ── Library facts (zero-LLM path) ─────────────────────────────────────────────
/**
 * One library fact, already rendered in the reader's language.
 *
 * Contact details, address and hours come from PUBLISHED system settings, not
 * from lib/library-info — restating them in code is exactly how the assistant
 * once quoted a phone number the admin panel had already replaced.
 */
export async function getLibraryFact(
  topic: LibraryInfoTopic,
  locale: AILocale,
): Promise<{ text: string; link?: string; dbQueries: number; cacheHit: boolean }> {
  const key = cacheKey(["fact", topic, locale]);
  const { value, hit } = await cached<{ text: string; link?: string }>("faq", key, async () => {
    const cfg = await getSiteConfig();
    const L = LIBRARY_INFO;
    const pick = (v: { en: string; km: string }) => (locale === "km" ? v.km : v.en);

    switch (topic) {
      case "hours":
        return { text: pick(cfg.hours), link: L.links.timings };
      case "location":
        return {
          text: `${pick(cfg.address)}${cfg.phone ? ` · ${cfg.phone}` : ""}${cfg.email ? ` · ${cfg.email}` : ""}`,
          link: L.links.contact,
        };
      case "contact":
        return {
          text: [cfg.phone, cfg.email, cfg.links.website].filter(Boolean).join(" · "),
          link: L.links.contact,
        };
      case "borrowing":
        return { text: pick(L.borrowing), link: L.links.rules };
      case "rules":
        return { text: pick(L.rules), link: L.links.rules };
      case "membership":
        return { text: pick(L.membership), link: L.links.rules };
      case "about":
        return { text: pick(L.about), link: L.links.about };
      case "mission":
        return { text: pick(L.mission), link: L.links.about };
      case "vision":
        return { text: pick(L.vision), link: L.links.about };
      case "values":
        return { text: pick(L.values), link: L.links.about };
      case "collection":
        return { text: pick(L.collection), link: L.links.collection };
      case "history":
        return { text: pick(L.history), link: L.links.journey };
      case "services":
        return { text: pick(L.services), link: L.links.about };
      default:
        return { text: "" };
    }
  });
  return { ...value, dbQueries: hit ? 0 : 1, cacheHit: hit };
}

/**
 * Everything a general library question might need, in one compact bundle.
 * Used when the router knows the question is about the library but not which
 * fact it wants — cheaper and more accurate than a model round-trip to pick a
 * tool, which is what the pre-2.0 `get_library_info` tool call cost.
 */
export async function getLibraryOverview(locale: AILocale): Promise<string[]> {
  const topics: LibraryInfoTopic[] = ["hours", "location", "contact", "borrowing", "collection"];
  const facts = await Promise.all(topics.map((t) => getLibraryFact(t, locale)));
  return facts
    .map((f, i) => (f.text ? `${topics[i]}: ${f.text}` : ""))
    .filter(Boolean);
}
