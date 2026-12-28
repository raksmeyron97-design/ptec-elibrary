// lib/books/listing.ts
//
// The E-Books listing's (/books) URL vocabulary and facet counts. Pure — no
// database, no React — so the server page, the client filter panel and the
// tests all read one definition of what a URL means.
//
// URL parameters, all optional:
//
//   q         free text (title, description, department, category)
//   dept      department NAMES, comma-separated; a repeated `dept=` (what a
//             GET form of checkboxes submits without JavaScript) means the
//             same thing. A single value is exactly the old single-select URL.
//   language  the stored language value ("Khmer", "English", …)
//   format    file format — still honoured, no longer offered (every book is
//             a PDF), so an old link keeps working
//   added     a "year added" bucket over `published_at` (ADDED_BUCKETS)
//   rating    a minimum average review rating (RATING_BUCKETS)
//   sort      SORT_KEYS; absent = newest
//   size      rows per page (lib/pagination.ts)
//   page      1-based page number
//
// Facet counts are DISJUNCTIVE: each section counts what its options would
// show with every OTHER active filter applied and its own ignored, so ticking
// a second department never makes the first one's count read 0. The rows are
// one cached read of the published collection (lib/books-data.ts), so a count
// costs no query. They cannot account for `q` (a text match decided in SQL)
// or `format`; while either is active the page shows no counts at all rather
// than numbers that disagree with the result list.

export const ADDED_BUCKETS = ["this_year", "last_5_years", "before_2020"] as const;
export type AddedBucket = (typeof ADDED_BUCKETS)[number];

export const RATING_BUCKETS = ["4", "3"] as const;
export type RatingBucket = (typeof RATING_BUCKETS)[number];

/** Every sort the data layer supports (SORT_MAP in lib/books-data.ts). */
export const SORT_KEYS = ["newest", "views", "downloads", "rating", "title_asc", "oldest"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

/** The raw search params of /books, as Next hands them over. */
export type RawListingParams = Record<string, string | string[] | undefined>;

/** A normalised listing URL. Absent values are `undefined`, never "". */
export type ListingQuery = {
  q?: string;
  dept: string[];
  language?: string;
  format?: string;
  added?: AddedBucket;
  rating?: RatingBucket;
  sort?: string;
  size?: string;
  page?: string;
};

const first = (v: string | string[] | undefined): string | undefined => {
  const s = Array.isArray(v) ? v[0] : v;
  const t = s?.trim();
  return t ? t : undefined;
};

/**
 * Department names from the `dept` parameter, in the order given, without
 * blanks or repeats. A comma separates names; a repeated parameter is
 * accepted too.
 */
export function parseDeptParam(raw: string | string[] | undefined): string[] {
  const parts = (Array.isArray(raw) ? raw : raw ? [raw] : []).flatMap((v) => v.split(","));
  const out: string[] = [];
  for (const p of parts) {
    const name = p.trim();
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

export function parseListingParams(raw: RawListingParams): ListingQuery {
  const added = first(raw.added);
  const rating = first(raw.rating);
  return {
    q: first(raw.q),
    dept: parseDeptParam(raw.dept),
    language: first(raw.language),
    format: first(raw.format),
    added: (ADDED_BUCKETS as readonly string[]).includes(added ?? "") ? (added as AddedBucket) : undefined,
    rating: (RATING_BUCKETS as readonly string[]).includes(rating ?? "") ? (rating as RatingBucket) : undefined,
    sort: first(raw.sort),
    size: first(raw.size),
    page: first(raw.page),
  };
}

/** Whether anything narrows the collection (sort, size and page do not). */
export function hasNarrowing(q: ListingQuery): boolean {
  return !!(q.q || q.dept.length || q.language || q.format || q.added || q.rating);
}

/** The narrowing filters a "Clear all" removes (the text query stays). */
export function activeFilterCount(q: ListingQuery): number {
  return q.dept.length + (q.language ? 1 : 0) + (q.format ? 1 : 0) + (q.added ? 1 : 0) + (q.rating ? 1 : 0);
}

/** Overrides for {@link listingHref}: `null` removes a parameter. */
export type ListingOverrides = { [K in keyof ListingQuery]?: ListingQuery[K] | null };

// Fixed order, so two links to the same view are the same string (and a
// page's links never differ from the URL the server canonicalises).
const PARAM_ORDER = ["q", "dept", "language", "format", "added", "rating", "sort", "size", "page"] as const;

/**
 * A link to the listing with `overrides` applied. Any change to what the list
 * holds resets the page, unless the override names a page itself.
 */
export function listingHref(basePath: string, current: ListingQuery, overrides: ListingOverrides = {}): string {
  const merged = { ...current } as Record<string, unknown>;
  for (const [k, v] of Object.entries(overrides)) merged[k] = v === null ? undefined : v;
  if (!("page" in overrides)) merged.page = undefined;
  const p = new URLSearchParams();
  for (const key of PARAM_ORDER) {
    const v = merged[key];
    if (Array.isArray(v)) {
      if (v.length) p.set(key, v.join(","));
    } else if (typeof v === "string" && v) {
      p.set(key, v);
    }
  }
  const qs = p.toString();
  return `${basePath}${qs ? `?${qs}` : ""}`;
}

/** The department list with `name` added or removed. */
export function toggleDept(current: string[], name: string): string[] {
  return current.includes(name) ? current.filter((d) => d !== name) : [...current, name];
}

// ── Year added ──────────────────────────────────────────────────────────────

// Built once and shared: an Intl formatter is costly to construct, and
// computeFacets() asks for the year several times per book.
const LIBRARY_YEAR = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Phnom_Penh", year: "numeric" });

/** The calendar year in Phnom Penh — the library's own year, not the server's. */
export function libraryYear(now: Date): number {
  return Number(LIBRARY_YEAR.format(now));
}

/**
 * The `published_at` range of a bucket, as ISO date bounds (`from` inclusive,
 * `before` exclusive). The same bounds filter the query (gte/lt) and the
 * counts, so the two cannot disagree. "Last 5 years" is this year and the
 * four before it — five calendar years, because the facet is a YEAR facet.
 */
export function addedRange(bucket: AddedBucket, now: Date): { from?: string; before?: string } {
  const year = libraryYear(now);
  switch (bucket) {
    case "this_year":
      return { from: `${year}-01-01` };
    case "last_5_years":
      return { from: `${year - 4}-01-01` };
    case "before_2020":
      return { before: "2020-01-01" };
  }
}

function inAdded(publishedAt: string | null, bucket: AddedBucket, now: Date): boolean {
  if (!publishedAt) return false;
  const day = publishedAt.slice(0, 10);
  const { from, before } = addedRange(bucket, now);
  if (from && day < from) return false;
  if (before && day >= before) return false;
  return true;
}

function inRating(avg: number | null, bucket: RatingBucket): boolean {
  return avg != null && avg >= Number(bucket);
}

// ── Facets ──────────────────────────────────────────────────────────────────

/** One published book, reduced to what the facets count. */
export type FacetRow = {
  department: string | null;
  language: string | null;
  publishedAt: string | null;
  avgRating: number | null;
};

type FacetKey = "dept" | "language" | "added" | "rating";

function matches(row: FacetRow, q: ListingQuery, now: Date, except: FacetKey | null): boolean {
  if (except !== "dept" && q.dept.length && !(row.department && q.dept.includes(row.department))) return false;
  if (except !== "language" && q.language && row.language !== q.language) return false;
  if (except !== "added" && q.added && !inAdded(row.publishedAt, q.added, now)) return false;
  if (except !== "rating" && q.rating && !inRating(row.avgRating, q.rating)) return false;
  return true;
}

export type Facets = {
  /** Published books in the whole collection. */
  total: number;
  /** Every department that holds a book, largest first, with its whole-collection count. */
  departmentsAll: { name: string; count: number }[];
  /** Per department, with every filter but department applied. */
  departments: Map<string, number>;
  /** Per stored language value, with every filter but language applied. */
  languages: { value: string; count: number }[];
  /** "Any" counts per section: the result size with that section cleared. */
  anyLanguage: number;
  anyAdded: number;
  anyRating: number;
  added: Record<AddedBucket, number>;
  rating: Record<RatingBucket, number>;
  /** Books with at least one review — no rating section or sort without them. */
  rated: number;
};

export function computeFacets(rows: readonly FacetRow[], q: ListingQuery, now: Date): Facets {
  const departments = new Map<string, number>();
  const all = new Map<string, number>();
  const languages = new Map<string, number>();
  const added = { this_year: 0, last_5_years: 0, before_2020: 0 } as Record<AddedBucket, number>;
  const rating = { "4": 0, "3": 0 } as Record<RatingBucket, number>;
  let anyLanguage = 0;
  let anyAdded = 0;
  let anyRating = 0;
  let rated = 0;

  for (const row of rows) {
    if (row.avgRating != null) rated++;
    if (row.department) all.set(row.department, (all.get(row.department) ?? 0) + 1);

    if (row.department && matches(row, q, now, "dept")) {
      departments.set(row.department, (departments.get(row.department) ?? 0) + 1);
    }
    if (matches(row, q, now, "language")) {
      anyLanguage++;
      if (row.language) languages.set(row.language, (languages.get(row.language) ?? 0) + 1);
    }
    if (matches(row, q, now, "added")) {
      anyAdded++;
      for (const b of ADDED_BUCKETS) if (inAdded(row.publishedAt, b, now)) added[b]++;
    }
    if (matches(row, q, now, "rating")) {
      anyRating++;
      for (const b of RATING_BUCKETS) if (inRating(row.avgRating, b)) rating[b]++;
    }
  }

  const byCount = <T extends { count: number }>(a: T & { key: string }, b: T & { key: string }) =>
    b.count - a.count || a.key.localeCompare(b.key);

  return {
    total: rows.length,
    departmentsAll: [...all]
      .map(([name, count]) => ({ name, count, key: name }))
      .sort(byCount)
      .map(({ name, count }) => ({ name, count })),
    departments,
    languages: [...languages]
      .map(([value, count]) => ({ value, count, key: value }))
      .sort(byCount)
      .map(({ value, count }) => ({ value, count })),
    anyLanguage,
    anyAdded,
    anyRating,
    added,
    rating,
    rated,
  };
}

/**
 * The year buckets worth offering: one that matches nothing, or everything
 * the section's "Any time" already matches, is a choice that changes nothing.
 * A bucket in the URL is always offered, so a reader can see what is applied.
 */
export function offeredAddedBuckets(f: Facets, selected: AddedBucket | undefined): AddedBucket[] {
  return ADDED_BUCKETS.filter((b) => b === selected || (f.added[b] > 0 && f.added[b] < f.anyAdded));
}

export function offeredRatingBuckets(f: Facets, selected: RatingBucket | undefined): RatingBucket[] {
  return RATING_BUCKETS.filter((b) => b === selected || f.rating[b] > 0);
}

// ── Numbers ─────────────────────────────────────────────────────────────────

const KHMER_DIGITS = "០១២៣៤៥៦៧៨៩";
const LISTING_NUMBER = new Intl.NumberFormat("en-US");

/**
 * A count for this page, in the page's own digits: Latin on /, Khmer on /km,
 * grouped by thousands ("1,963" / "១ ៩៦៣").
 *
 * The rest of the site deliberately prints Latin digits in Khmer
 * (`formatCount()` in lib/collection-stats.ts); this page follows its design,
 * which asks for Khmer numerals. Khmer groups with a narrow no-break space
 * rather than the dot ICU emits, so a number never wraps between its groups.
 */
export function listingNumber(n: number, locale: string): string {
  const latin = LISTING_NUMBER.format(n);
  if (locale !== "km") return latin;
  return latin.replace(/,/g, "\u202F").replace(/[0-9]/g, (d) => KHMER_DIGITS[Number(d)]);
}
