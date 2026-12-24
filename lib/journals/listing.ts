// lib/journals/listing.ts
//
// The /journals listing: what its address means, which articles it selects,
// and the filters it offers. Pure and browser-safe — the page and the filter
// form build every URL from listingHref(), and the counts beside the filters
// use the same predicate as the results they lead to.
//
// A filter that takes several values repeats its parameter
// (`?year=2023&year=2021`): that is what a plain GET form sends, so the
// filters work without JavaScript, and a link holding one value reads as it
// always did.

import { academicTextToPlainText } from "@/lib/publications/citations";
import { articleAccess, type ArticleAccessKind } from "@/lib/publications/article-access";
import { citationYear } from "@/lib/citations";
import type { ArticleType, Publication } from "@/lib/publications";

export type RawParams = Record<string, string | string[] | undefined>;

export const FACETS = ["access", "journal", "year", "type"] as const;
export type FacetKey = (typeof FACETS)[number];

export const ACCESS_KINDS: readonly ArticleAccessKind[] = ["open", "readHere", "publisher", "recordOnly"];
export const ARTICLE_TYPES: readonly ArticleType[] = ["article", "review", "account", "editorial"];

export type ListingQuery = Record<FacetKey, string[]> & {
  q: string;
  keyword: string;
  subject: string;
  language: string;
  /** Only articles with a PTEC author. */
  ptec: boolean;
  sort: string;
  size: string;
};

export function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function allParams(value: string | string[] | undefined): string[] {
  const list = (Array.isArray(value) ? value : [value]).map((v) => v?.trim() ?? "").filter(Boolean);
  return [...new Set(list)];
}

export function parseListingQuery(params: RawParams): ListingQuery {
  return {
    q: firstParam(params.q),
    keyword: firstParam(params.keyword),
    subject: firstParam(params.subject),
    language: firstParam(params.language),
    ptec: firstParam(params.ptec) === "1",
    access: allParams(params.access).filter((v) => (ACCESS_KINDS as readonly string[]).includes(v)),
    journal: allParams(params.journal),
    year: allParams(params.year),
    type: allParams(params.type),
    sort: firstParam(params.sort),
    size: firstParam(params.size),
  };
}

/** Every parameter of the listing, in the order an address writes them. */
export const PARAM_ORDER: readonly string[] = ["q", "keyword", "subject", "language", "ptec", ...FACETS, "sort", "size"];

/** The query as URL parameters, in that order. The page number is never kept: a changed list starts at page 1. */
export function listingParams(query: ListingQuery): [string, string][] {
  const out: [string, string][] = [];
  const add = (key: string, value: string) => value && out.push([key, value]);
  add("q", query.q);
  add("keyword", query.keyword);
  add("subject", query.subject);
  add("language", query.language);
  if (query.ptec) add("ptec", "1");
  for (const key of FACETS) for (const value of query[key]) add(key, value);
  add("sort", query.sort);
  add("size", query.size);
  return out;
}

export function listingHref(basePath: string, query: ListingQuery): string {
  const qs = new URLSearchParams(listingParams(query)).toString();
  return `${basePath}${qs ? `?${qs}` : ""}`;
}

/** Whether anything narrows the list (its order and page size do not). */
export function isNarrowed(query: ListingQuery): boolean {
  return !!(
    query.q ||
    query.keyword ||
    query.subject ||
    query.language ||
    query.ptec ||
    FACETS.some((key) => query[key].length > 0)
  );
}

/** Everything off except the reader's order and page size. */
export function clearFilters(query: ListingQuery): ListingQuery {
  return {
    ...query,
    q: "",
    keyword: "",
    subject: "",
    language: "",
    ptec: false,
    access: [],
    journal: [],
    year: [],
    type: [],
  };
}

const DOI_PREFIX = /^(?:https?:\/\/(?:dx\.)?doi\.org(?:\/|$)|(?:dx\.)?doi\.org(?:\/|$)|doi:\s*)/i;

/**
 * The DOI, or start of one, that a search text names; null when it names
 * none. Accepts the bare number, `doi:` and any doi.org address.
 */
export function doiNeedle(q: string): string | null {
  const text = q.trim();
  const named = DOI_PREFIX.test(text);
  let rest = text.replace(DOI_PREFIX, "").trim();
  if (!named && !/^10\.\d{4,}/.test(rest)) return null;
  try {
    rest = decodeURIComponent(rest);
  } catch {
    // Not an encoded address: search it as typed.
  }
  // A DOI copied from the end of a sentence brings the full stop with it.
  return rest.replace(/[.,;]+$/, "").toLowerCase();
}

export function matchesQuery(pub: Publication, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const doi = doiNeedle(needle);
  // "https://doi.org/" alone names no article.
  if (doi === "") return false;
  if (doi && pub.doi && pub.doi.trim().replace(DOI_PREFIX, "").toLowerCase().includes(doi)) return true;
  return [
    pub.title,
    pub.title_km,
    academicTextToPlainText(pub.abstract, pub.references),
    pub.author_names,
    pub.journal_name,
    ...(pub.keywords ?? []),
  ].some((field) => field?.toLowerCase().includes(needle));
}

/** One article as the filters see it. */
export type ListingRow = {
  pub: Publication;
  access: ArticleAccessKind;
  /** The journal's slug, or the name an article outside every public journal carries. */
  journal: string | null;
  /** The article's own year; null when the record does not state one. */
  year: string | null;
  type: string;
  ptec: boolean;
};

export function toListingRow(
  pub: Publication,
  journalSlugById: ReadonlyMap<string, string>,
  ptecIds: ReadonlySet<string>,
): ListingRow {
  return {
    pub,
    access: articleAccess(pub).kind,
    journal: (pub.journal_id && journalSlugById.get(pub.journal_id)) || pub.journal_name?.trim() || null,
    // citationYear() falls back to the date the record was added here, which
    // is not when the article was published.
    year: pub.publication_date ? citationYear(pub) : null,
    type: pub.article_type,
    ptec: ptecIds.has(pub.id),
  };
}

/** `?journal=` also takes a journal NAME (links made before journals had pages): give it its slug. */
export function resolveJournalNames(query: ListingQuery, rows: readonly ListingRow[]): ListingQuery {
  const known = new Set(rows.map((r) => r.journal));
  const journal = query.journal.map((v) => (known.has(v) ? v : (rows.find((r) => r.pub.journal_name === v)?.journal ?? v)));
  return { ...query, journal: [...new Set(journal)] };
}

const sameText = (list: readonly string[] | null | undefined, value: string) =>
  (list ?? []).some((v) => v.toLowerCase() === value.toLowerCase());

/** Several values of one filter widen it; different filters narrow each other. */
function selects(row: ListingRow, query: ListingQuery, except?: FacetKey | "ptec"): boolean {
  if (query.keyword && !sameText(row.pub.keywords, query.keyword)) return false;
  if (query.subject && !sameText(row.pub.subjects, query.subject)) return false;
  if (query.language && row.pub.language !== query.language) return false;
  if (query.ptec && except !== "ptec" && !row.ptec) return false;
  return FACETS.every(
    (key) => key === except || query[key].length === 0 || (row[key] !== null && query[key].includes(row[key])),
  );
}

export type FacetOption = { value: string; count: number };
export type ListingFacets = Record<FacetKey, FacetOption[]> & { ptec: FacetOption[] };

/**
 * The matching articles, and each filter's values with the number of articles
 * a click would leave. A filter that cannot narrow anything — one value in
 * the whole collection — is empty, unless it is already applied.
 */
export function filterListing(
  rows: readonly ListingRow[],
  query: ListingQuery,
): { matched: ListingRow[]; facets: ListingFacets } {
  const found = query.q ? rows.filter((r) => matchesQuery(r.pub, query.q)) : rows;

  const facet = (key: FacetKey): FacetOption[] => {
    const values = new Set<string>(query[key]);
    for (const r of rows) if (r[key] !== null) values.add(r[key]);
    if (values.size < 2 && query[key].length === 0) return [];
    const counts = new Map<string, number>();
    for (const r of found) {
      const value = r[key];
      if (value !== null && selects(r, query, key)) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    const options = [...values]
      .map((value) => ({ value, count: counts.get(value) ?? 0 }))
      .filter((o) => o.count > 0 || query[key].includes(o.value));
    const rank = (list: readonly string[]) => (a: FacetOption, b: FacetOption) => list.indexOf(a.value) - list.indexOf(b.value);
    if (key === "access") return options.sort(rank(ACCESS_KINDS));
    if (key === "type") return options.sort(rank(ARTICLE_TYPES));
    if (key === "year") return options.sort((a, b) => b.value.localeCompare(a.value));
    return options.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  };

  const ptecTotal = rows.filter((r) => r.ptec).length;
  const showPtec = query.ptec || (ptecTotal > 0 && ptecTotal < rows.length);
  return {
    matched: found.filter((r) => selects(r, query)),
    facets: {
      ptec: showPtec ? [{ value: "1", count: found.filter((r) => r.ptec && selects(r, query, "ptec")).length }] : [],
      access: facet("access"),
      journal: facet("journal"),
      year: facet("year"),
      type: facet("type"),
    },
  };
}

/** The article's own date. The day a record was added here is not one. */
function articleTime(p: Publication): number | null {
  const t = p.publication_date ? new Date(p.publication_date).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
}

/** By date, with undated articles last whichever way the dated ones run. */
function byDate(direction: 1 | -1) {
  return (a: Publication, b: Publication) => {
    const x = articleTime(a);
    const y = articleTime(b);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return (x - y) * direction;
  };
}

/** The two orders the page offers, and three that older links may still name. */
export const SORTERS: Record<string, (a: Publication, b: Publication) => number> = {
  newest: byDate(-1),
  title: (a, b) => a.title.localeCompare(b.title),
  oldest: byDate(1),
  views: (a, b) => (b.view_count || 0) - (a.view_count || 0),
  downloads: (a, b) => (b.download_count || 0) - (a.download_count || 0),
};
export const OFFERED_SORTS = ["newest", "title"] as const;

export function resolveSort(raw: string): string {
  return Object.hasOwn(SORTERS, raw) ? raw : "newest";
}
