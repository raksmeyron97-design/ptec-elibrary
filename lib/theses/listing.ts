// lib/theses/listing.ts
//
// The /theses listing: what its address means, which theses it selects, and
// the filters it offers. Pure and browser-safe. The counts beside the filters
// use the same predicate as the results they lead to (the /journals listing
// works the same way: lib/journals/listing.ts).
//
// A filter that takes several values repeats its parameter
// (`?cohort=4&cohort=3`): that is what a plain GET form sends, so the filters
// work without JavaScript, and an older link holding one value reads as it
// always did.

import { citationNames } from "@/lib/resources/contributor-identity";
import { getKeywords, type ResearchReport } from "@/lib/theses/report-fields";

export type RawParams = Record<string, string | string[] | undefined>;

/** The filters with a tick box per value. */
export const FACETS = ["program", "faculty", "cohort", "year"] as const;
export type FacetKey = (typeof FACETS)[number];

/** The filters with too many values for a column: one searchable dropdown each. */
export const PICKERS = ["by", "advisor", "keyword"] as const;
export type PickerKey = (typeof PICKERS)[number];

export type ListingQuery = Record<FacetKey, string[]> &
  Record<PickerKey, string> & {
    q: string;
    /** Only theses whose PDF the library holds. */
    pdf: boolean;
    /**
     * The whole author line of a record, as older links carry it. `by` is one
     * person, wherever they stand in the line; the two select differently, so
     * an old link keeps its own parameter and its own results.
     */
    author: string;
    sort: string;
    size: string;
  };

/** Every parameter of the listing, in the order an address writes them. */
export const PARAM_ORDER = [
  "q", ...FACETS, "pdf", "author", ...PICKERS, "sort", "size",
] as const;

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
    program: allParams(params.program),
    faculty: allParams(params.faculty),
    cohort: allParams(params.cohort),
    year: allParams(params.year),
    pdf: firstParam(params.pdf) === "1",
    author: firstParam(params.author),
    by: firstParam(params.by),
    advisor: firstParam(params.advisor),
    keyword: firstParam(params.keyword),
    sort: firstParam(params.sort),
    size: firstParam(params.size),
  };
}

/** The query as URL parameters. The page number is never kept: a changed list starts at page 1. */
export function listingParams(query: ListingQuery): [string, string][] {
  return PARAM_ORDER.flatMap((key): [string, string][] => {
    const value = query[key];
    if (typeof value === "boolean") return value ? [[key, "1"]] : [];
    return [value].flat().filter(Boolean).map((v) => [key, v]);
  });
}

export function listingHref(basePath: string, query: ListingQuery): string {
  const qs = new URLSearchParams(listingParams(query)).toString();
  return `${basePath}${qs ? `?${qs}` : ""}`;
}

/** Everything off except the reader's order and page size. */
export function clearFilters(query: ListingQuery): ListingQuery {
  return { ...parseListingQuery({}), sort: query.sort, size: query.size };
}

/** Whether anything narrows the list (its order and page size do not). */
export function isNarrowed(query: ListingQuery): boolean {
  return listingParams(clearFilters(query)).length < listingParams(query).length;
}

/** One thesis as the filters see it. */
export type ListingRow = Record<FacetKey, string | null> & {
  report: ResearchReport;
  pdf: boolean;
  /** The author line as stored, and the people in it. */
  author: string | null;
  authors: string[];
  advisor: string | null;
  keywords: string[];
};

const text = (value: unknown): string | null => (value == null ? null : String(value).trim() || null);

export function toListingRow(report: ResearchReport): ListingRow {
  return {
    report,
    program: text(report.program),
    faculty: text(report.faculty),
    cohort: text(report.cohort),
    year: text(report.academic_year),
    pdf: report.has_file === true,
    author: text(report.author_names),
    authors: citationNames(report.author_names),
    advisor: text(report.advisor_name),
    keywords: getKeywords(report),
  };
}

/** The search text without the characters the database search has always dropped. */
function searchNeedle(q: string): string {
  return q.replace(/[%,()\\*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200).toLowerCase();
}

/** The same fields getTheses({ q }) searches, so `?q=` finds what it always did. */
export function matchesQuery(row: ListingRow, q: string): boolean {
  const needle = searchNeedle(q);
  if (!needle) return true;
  return [row.report.title, row.author, row.advisor, row.report.doi, ...row.keywords].some((field) =>
    text(field)?.toLowerCase().includes(needle),
  );
}

type FilterKey = FacetKey | PickerKey | "pdf";

/** Several values of one filter widen it; different filters narrow each other. */
function selects(row: ListingRow, query: ListingQuery, except?: FilterKey): boolean {
  if (query.author && row.author !== query.author) return false;
  if (query.by && except !== "by" && !row.authors.includes(query.by)) return false;
  if (query.advisor && except !== "advisor" && row.advisor !== query.advisor) return false;
  if (query.keyword && except !== "keyword" && !row.keywords.includes(query.keyword)) return false;
  if (query.pdf && except !== "pdf" && !row.pdf) return false;
  return FACETS.every((key) => {
    const value = row[key];
    return key === except || query[key].length === 0 || (value !== null && query[key].includes(value));
  });
}

export type FacetOption = { value: string; count: number };
export type ListingFacets = Record<FacetKey | PickerKey | "pdf", FacetOption[]>;

const byText = (a: FacetOption, b: FacetOption) => a.value.localeCompare(b.value, undefined, { numeric: true });

/**
 * The matching theses, and each filter's values with the number of theses a
 * choice would leave. A filter that cannot narrow anything (one value in the
 * whole collection, or a PDF for every thesis) is empty, unless it is applied.
 */
export function filterListing(
  rows: readonly ListingRow[],
  query: ListingQuery,
): { matched: ListingRow[]; facets: ListingFacets } {
  const found = query.q ? rows.filter((r) => matchesQuery(r, query.q)) : rows;

  const options = (key: FacetKey | PickerKey, valuesOf: (r: ListingRow) => readonly string[]): FacetOption[] => {
    const chosen = [query[key]].flat().filter(Boolean);
    const all = new Set([...chosen, ...rows.flatMap(valuesOf)]);
    if (all.size < 2 && chosen.length === 0) return [];
    const counts = new Map<string, number>();
    for (const r of found) {
      if (!selects(r, query, key)) continue;
      for (const value of new Set(valuesOf(r))) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return [...all]
      .map((value) => ({ value, count: counts.get(value) ?? 0 }))
      .filter((o) => o.count > 0 || chosen.includes(o.value));
  };
  const one = (key: "advisor" | FacetKey) => (r: ListingRow) => (r[key] === null ? [] : [r[key]]);

  const byCount = (a: FacetOption, b: FacetOption) => b.count - a.count || byText(a, b);
  const latest = (a: FacetOption, b: FacetOption) => byText(b, a);
  const withPdf = rows.filter((r) => r.pdf).length;
  const showPdf = query.pdf || (withPdf > 0 && withPdf < rows.length);

  return {
    matched: found.filter((r) => selects(r, query)),
    facets: {
      program: options("program", one("program")).sort(byCount),
      faculty: options("faculty", one("faculty")).sort(byCount),
      cohort: options("cohort", one("cohort")).sort(latest),
      year: options("year", one("year")).sort(latest),
      pdf: showPdf ? [{ value: "1", count: found.filter((r) => r.pdf && selects(r, query, "pdf")).length }] : [],
      by: options("by", (r) => r.authors).sort(byText),
      advisor: options("advisor", one("advisor")).sort(byText),
      keyword: options("keyword", (r) => r.keywords).sort(byText),
    },
  };
}

const added = (r: ResearchReport) => new Date(r.created_at).getTime();

/** The orders the page offers. */
export const SORTERS = {
  newest: (a, b) => added(b) - added(a),
  oldest: (a, b) => added(a) - added(b),
  views: (a, b) => (b.view_count || 0) - (a.view_count || 0),
  downloads: (a, b) => (b.download_count || 0) - (a.download_count || 0),
  title: (a, b) => String(a.title).localeCompare(String(b.title)),
} satisfies Record<string, (a: ResearchReport, b: ResearchReport) => number>;
export type SortKey = keyof typeof SORTERS;

export function resolveSort(raw: string): SortKey {
  return Object.hasOwn(SORTERS, raw) ? (raw as SortKey) : "newest";
}
