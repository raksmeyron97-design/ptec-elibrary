// The search relevance model — ONE documented place that decides how a result
// scores and how a result list is ordered. `/api/search/native` builds
// candidates and calls into here; nothing else may score a search result.
//
// The model, strongest signal first (docs/search-ranking.md):
//
//   exact title > exact ISBN = exact call number > title prefix > title contains
//   > exact author > author contains > exact subject > subject contains
//   > keywords > abstract/body > PDF page text > per-term partial matches
//   > popularity (views, downloads, rating) > recency
//
// Two rules are structural, not tuning:
//
//  1. RELEVANCE DOMINATES POPULARITY. The popularity and recency boosts are
//     capped at POPULARITY_CAP_RATIO of the relevance score they ride on, so
//     a heavily-viewed record with a weak match can reorder only within a
//     narrow band of equally-weak matches and can never overtake a stronger
//     field match. A record that matched nothing gets no boost at all.
//  2. A MATCH IS A MATCH IN THE READER'S SCRIPT. Latin terms must begin a
//     word; Khmer terms match anywhere, because Khmer has none. The pool is
//     still built with an unanchored `ilike`, so this is where an accidental
//     infix — "mining" inside "Examining", "one" inside "Smartphone" — stops
//     being scored as relevance. See termMatches() in ./normalize.
//  3. EVERY SORT IS A TOTAL ORDER. `compareBySort` ends in the record id, so
//     two requests for the same page return the same page — pagination and
//     the benchmark both depend on that.
//
// Pure and browser-safe on purpose: no DB, no `server-only`, so the tests and
// scripts/search-benchmark.ts exercise the real function.

import {
  boundedEditDistance,
  isbnEquals,
  normalizeSearchText,
  queryIsbn,
  termMatches,
  tokenizeSearchQuery,
  typoTolerance,
} from "./normalize";
import { gradeAgreement, gradesIn } from "./grade";

export type SearchResultType = "book" | "research" | "publication" | "catalog" | "learning_path" | "post";
export type ActiveSearchType = "all" | SearchResultType;
export type SearchSort = "relevance" | "newest" | "oldest" | "title" | "views" | "downloads" | "rating";

/** Fields the scorer reports as "why this result" (`matchedFields`). */
export type MatchedField =
  | "title"
  | "isbn"
  | "author"
  | "subject"
  | "keywords"
  | "abstract"
  | "pdf"
  | "text"
  | "curated"
  | "callnumber";

export type SearchResult = {
  id: string;
  ref: string;
  type: SearchResultType;
  title: string;
  author: string;
  coverUrl: string | null;
  url: string;
  year?: number | null;
  department?: string | null;
  language?: string | null;
  category?: string | null;
  subject?: string | null;
  isbn?: string | null;
  publisher?: string | null;
  rating?: number | null;
  views?: number;
  downloadCount?: number;
  excerpt?: string | null;
  keywords?: string[];
  format?: string | null;
  /** One of AVAILABILITY_VALUES (lib/search/availability.ts). */
  availability?: string | null;
  /** Physical catalog only, from the record's own copy counters. */
  copiesAvailable?: number | null;
  copiesTotal?: number | null;
  shelfLocation?: string | null;
  /** Physical catalog only: Dewey Decimal class of the work (migration 0140). */
  ddc?: string | null;
  /** DDC subject class for the Subject filter (lib/search/subject-class.ts). */
  subjectClass?: string | null;
  score?: number;
  /** The score WITHOUT the popularity/recency boost — what ranks across collections. */
  relevance?: number;
  /** An exact title, ISBN or call number: the reader named this record. */
  identity?: boolean;
  matchedFields?: string[];
  /** Learning-path variant only: total steps, module count, and estimated minutes. */
  pathSteps?: number;
  pathModules?: number;
  pathDurationMin?: number | null;
  actions?: {
    view?: string;
    read?: string;
    download?: string;
    cite?: string;
    save?: string;
  };
};

/** A result plus the text the scorer reads. The route strips these before
 *  the response leaves the server. */
export type Candidate = SearchResult & {
  searchableText: string;
  titleText: string;
  authorText: string;
  subjectText: string;
  keywordText: string;
  bodyText: string;
  dateValue: number;
  popularityValue: number;
};

export const RANKING_WEIGHTS = {
  titleExact: 260,
  isbnExact: 250,
  /**
   * A print book's call number, typed as printed on the spine ("395.1 ឈូក").
   * Identity, like an ISBN: before Phase 9.1 it scored only as "any text" (8),
   * so every title containing ឈូក outranked the one book the reader named.
   */
  callNumberExact: 250,
  /** A DDC class a call number is filed under ("621.38" → "621.38 DOB", not "621.381 X"). */
  callNumberClass: 120,
  titlePrefix: 190,
  titleContains: 145,
  authorExact: 125,
  authorContains: 96,
  subjectExact: 100,
  subjectContains: 74,
  keywords: 60,
  abstract: 30,
  termTitle: 22,
  termAuthor: 18,
  termSubject: 14,
  termKeywords: 10,
  termAbstract: 6,
  /** A query term one typo away from a title word ("practicl" ~ "practical"). */
  termTitleFuzzy: 16,
  /**
   * The title names the school grade the reader asked for, in either script:
   * "grade 5" and ថ្នាក់ទី៥ are one fact (lib/search/grade.ts). Keyword-strength,
   * because it is the only credit a Khmer textbook can earn from an English
   * query — without it that row scored zero and was dropped as noise.
   */
  gradeTitle: 60,
  pdfPage: 42,
  anyText: 8,
  /** Ceiling of the three popularity components together (8 + 10 + 7.5). */
  popularityMax: 25.5,
  recencyMax: 5,
} as const;

/** Popularity + recency may add at most this fraction of the relevance score. */
export const POPULARITY_CAP_RATIO = 0.25;

/** The query, prepared once per request rather than once per candidate. */
export type PreparedQuery = {
  raw: string;
  normalized: string;
  /** Normalized terms other than the whole query, for partial credit. */
  terms: string[];
  /** Canonical ISBN when the whole query is one, else null. */
  isbn: string | null;
  /** School grades (1–12) the query names, in either script; empty when none. */
  grades: number[];
};

export function prepareQuery(raw: string): PreparedQuery {
  const normalized = normalizeSearchText(raw);
  const terms = tokenizeSearchQuery(raw)
    .map(normalizeSearchText)
    .filter((t) => t && t !== normalized);
  return { raw, normalized, terms: Array.from(new Set(terms)), isbn: queryIsbn(raw), grades: gradesIn(raw) };
}

/** Khmer digits to ASCII: call numbers are stored with ASCII digits, and a reader may type ៣៩៥.១. */
function foldDigits(value: string): string {
  return value.replace(/[០-៩]/g, (d) => String(d.charCodeAt(0) - 0x17e0));
}

/** A query that starts with a DDC class — three digits — can be a call number. */
const CALL_NUMBER_QUERY = /^\d{3}(?: |$)/;

export function pageHitKey(type: string, id: string): string {
  return `${type}:${id}`;
}

/**
 * True when the title names a school grade and none of them is the one the
 * query asks for. A REFUTATION, not an absence of evidence: the caller drops
 * such a row even where it protects zero-score rows (the trigram seeds), since
 * to a trigram index ថ្នាក់ទី១ resembles every ថ្នាក់ទី… title in the library.
 */
export function refutesQueryGrade(titleText: string, query: PreparedQuery): boolean {
  return query.grades.length > 0 && gradeAgreement(titleText, query.grades) === "conflict";
}

/**
 * Relevance of one candidate for one query. Returns the candidate as a
 * `SearchResult` with `score` and `matchedFields` set and the scorer-only
 * text fields removed.
 */
export function searchScore(row: Candidate, query: PreparedQuery, pageHitIds: ReadonlySet<string>): SearchResult {
  const q = query.normalized;
  const matched = new Set<MatchedField>();
  let relevance = 0;
  let identity = false;

  const title = normalizeSearchText(row.titleText);
  const author = normalizeSearchText(row.authorText);
  const subject = normalizeSearchText(row.subjectText);
  const keywords = normalizeSearchText(row.keywordText);
  const body = normalizeSearchText(row.bodyText);

  const bump = (amount: number, field: MatchedField) => {
    relevance += amount;
    matched.add(field);
  };

  if (q) {
    if (title === q) { bump(RANKING_WEIGHTS.titleExact, "title"); identity = true; }
    else if (title.startsWith(q)) bump(RANKING_WEIGHTS.titlePrefix, "title");
    else if (termMatches(title, q)) bump(RANKING_WEIGHTS.titleContains, "title");

    if (query.isbn && isbnEquals(row.isbn, query.isbn)) { bump(RANKING_WEIGHTS.isbnExact, "isbn"); identity = true; }

    const callQuery = foldDigits(q);
    if (CALL_NUMBER_QUERY.test(callQuery) && (row.ddc || row.shelfLocation)) {
      const callNumbers = [row.ddc, row.shelfLocation].filter(Boolean).map((c) => foldDigits(normalizeSearchText(c)));
      if (callNumbers.includes(callQuery)) { bump(RANKING_WEIGHTS.callNumberExact, "callnumber"); identity = true; }
      else if (callNumbers.some((c) => c.startsWith(`${callQuery} `))) bump(RANKING_WEIGHTS.callNumberClass, "callnumber");
    }

    if (author === q) bump(RANKING_WEIGHTS.authorExact, "author");
    else if (termMatches(author, q)) bump(RANKING_WEIGHTS.authorContains, "author");

    if (subject === q) bump(RANKING_WEIGHTS.subjectExact, "subject");
    else if (termMatches(subject, q)) bump(RANKING_WEIGHTS.subjectContains, "subject");

    if (termMatches(keywords, q)) bump(RANKING_WEIGHTS.keywords, "keywords");
    if (termMatches(body, q)) bump(RANKING_WEIGHTS.abstract, "abstract");
  }

  let titleWords: string[] | null = null;
  for (const term of query.terms) {
    let hit = false;
    if (termMatches(title, term)) { bump(RANKING_WEIGHTS.termTitle, "title"); hit = true; }
    if (termMatches(author, term)) { bump(RANKING_WEIGHTS.termAuthor, "author"); hit = true; }
    if (termMatches(subject, term)) { bump(RANKING_WEIGHTS.termSubject, "subject"); hit = true; }
    if (termMatches(keywords, term)) { bump(RANKING_WEIGHTS.termKeywords, "keywords"); hit = true; }
    if (termMatches(body, term)) { bump(RANKING_WEIGHTS.termAbstract, "abstract"); hit = true; }
    if (hit) continue;

    // Typo tolerance, title words only, bounded: a term that matched nothing
    // anywhere may still be one edit from a word in the title.
    const tolerance = typoTolerance(term);
    if (tolerance === 0) continue;
    titleWords ??= title.split(" ").filter((w) => w.length >= 4);
    if (titleWords.some((w) => boundedEditDistance(term, w, tolerance) <= tolerance)) {
      bump(RANKING_WEIGHTS.termTitleFuzzy, "title");
    }
  }

  if (pageHitIds.has(pageHitKey(row.type, row.id))) bump(RANKING_WEIGHTS.pdfPage, "pdf");
  if (relevance === 0 && q && termMatches(normalizeSearchText(row.searchableText), q))
    bump(RANKING_WEIGHTS.anyText, "text");

  // A grade the reader names is a constraint, not a word. A title naming it
  // earns credit whichever script either side is in; a title naming only a
  // DIFFERENT grade is not an answer, however well its other words matched —
  // a Khmer query is matched as a substring, so ថ្នាក់ទី១ (grade 1) used to
  // return every ថ្នាក់ទី១០, ១១ and ១២ book as a title match. Its relevance is
  // zeroed, which `rankCandidates` reads as "not a result". Identity (an exact
  // title, ISBN or call number) is never overruled.
  if (query.grades.length) {
    if (gradeAgreement(row.titleText, query.grades) === "match") bump(RANKING_WEIGHTS.gradeTitle, "title");
    else if (!identity && refutesQueryGrade(row.titleText, query)) {
      relevance = 0;
      matched.clear();
    }
  }

  const popularity =
    (Math.min(row.views ?? 0, 1200) / 1200) * 8 +
    (Math.min(row.downloadCount ?? 0, 800) / 800) * 10 +
    Math.min(Number(row.rating ?? 0), 5) * 1.5;
  const age = row.year ? Math.max(0, new Date().getFullYear() - row.year) : null;
  const recency = age === null ? 0 : Math.max(0, RANKING_WEIGHTS.recencyMax - age * 0.35);
  const boost = Math.min(popularity + recency, relevance * POPULARITY_CAP_RATIO);

  const score = Math.round((relevance + boost) * 100) / 100;

  return {
    ...row,
    score,
    relevance: Math.round(relevance * 100) / 100,
    identity,
    matchedFields: Array.from(matched),
    searchableText: undefined,
    titleText: undefined,
    authorText: undefined,
    subjectText: undefined,
    keywordText: undefined,
    bodyText: undefined,
    dateValue: undefined,
    popularityValue: undefined,
  } as SearchResult;
}

const byScore = (a: SearchResult, b: SearchResult) => (b.score ?? 0) - (a.score ?? 0);
const byId = (a: SearchResult, b: SearchResult) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Total order for every sort mode. Each mode's own key first, then relevance,
 * then the record id — never a tie left to the input order.
 */
export function compareBySort(a: SearchResult, b: SearchResult, sort: SearchSort): number {
  switch (sort) {
    case "newest":
      return (b.year ?? 0) - (a.year ?? 0) || byScore(a, b) || byId(a, b);
    case "oldest":
      return (a.year ?? 9999) - (b.year ?? 9999) || byScore(a, b) || byId(a, b);
    case "title":
      return a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) || byScore(a, b) || byId(a, b);
    case "views":
      return (b.views ?? 0) - (a.views ?? 0) || byScore(a, b) || byId(a, b);
    case "downloads":
      return (b.downloadCount ?? 0) - (a.downloadCount ?? 0) || byScore(a, b) || byId(a, b);
    case "rating":
      return (b.rating ?? 0) - (a.rating ?? 0) || byScore(a, b) || byId(a, b);
    case "relevance":
    default:
      return byScore(a, b) || (b.views ?? 0) - (a.views ?? 0) || byId(a, b);
  }
}

/**
 * The order of a list that mixes collections — the blended "All" list
 * (Phase 9.2, docs/UNIFIED-DISCOVERY.md).
 *
 * A record the reader NAMED — exact title, ISBN or call number — leads,
 * whichever library holds it. After that only RELEVANCE counts: popularity and
 * recency may reorder results within one collection (compareBySort), never
 * across them. Print has no views, downloads or ratings by construction, so a
 * popularity boost across collections would place every e-book above the
 * equally relevant book on the shelf. Other sort modes (newest, title, …) are
 * the reader's explicit choice and apply as they do everywhere.
 *
 * An EXACT tie — the same title held as an e-book and on the shelf, both named,
 * equally relevant — puts the digital copy first: it can be read this minute.
 * That decides ties only, never an order relevance has already decided.
 */
export function compareAcrossCollections(a: SearchResult, b: SearchResult, sort: SearchSort): number {
  if (sort !== "relevance") return compareBySort(a, b, sort);
  return (
    Number(Boolean(b.identity)) - Number(Boolean(a.identity)) ||
    (b.relevance ?? b.score ?? 0) - (a.relevance ?? a.score ?? 0) ||
    Number(a.type === "catalog") - Number(b.type === "catalog") ||
    byId(a, b)
  );
}

export function parseSort(value: string | null): SearchSort {
  if (value === "newest" || value === "oldest" || value === "title" || value === "views" || value === "downloads" || value === "rating") {
    return value;
  }
  if (value === "most_viewed") return "views";
  if (value === "most_downloaded") return "downloads";
  if (value === "top_rated") return "rating";
  return "relevance";
}
