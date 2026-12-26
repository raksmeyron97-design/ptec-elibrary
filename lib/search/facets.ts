// Pure faceting logic shared by /api/search/native (server) and the /search
// sidebar (client). Facet filters are applied in memory over the candidate
// pool the search already fetched, so live per-value counts never require
// extra queries (no N+1) and multi-select within a dimension is a cheap OR.
//
// Wire format: comma-separated values in the existing URL param names
// (`subject=Math,Science&lang=km`), so old single-value links keep working.
// A value that itself contains a comma cannot round-trip; it simply becomes
// a selected chip with count 0 rather than an error.
//
// `classes` (param `class`) is the Subject filter since Phase 9.2: one DDC
// class vocabulary over the digital and the physical library
// (lib/search/subject-class.ts). `subjects` — the category NAME — stays
// parseable and countable so old links and the advanced search keep working;
// the sidebar simply no longer lists it.
//
// `years` also takes a RANGE, `year=2015-2023` (the page's year slider), beside
// single years. A range is a selection, never a listed value: the counts stay
// one per year, and the years inside it read as selected.

import { compareSubjectClass } from "./subject-class";

export const FACET_DIMENSIONS = ["types", "classes", "subjects", "langs", "years", "availability"] as const;
export type FacetDimension = (typeof FACET_DIMENSIONS)[number];

export type FacetSelections = Record<FacetDimension, string[]>;

export type FacetCount = { value: string; count: number; selected: boolean };
export type SearchFacetCounts = Record<FacetDimension, FacetCount[]>;

export type FacetableRow = {
  type: string;
  /** DDC class (lib/search/subject-class.ts); null when the record has none. */
  subjectClass?: string | null;
  subject?: string | null;
  category?: string | null;
  language?: string | null;
  year?: number | null;
  availability?: string | null;
};

/** URL param name for each dimension (also the API query-param contract). */
export const FACET_PARAM_KEYS: Record<FacetDimension, string> = {
  types: "types",
  classes: "class",
  subjects: "subject",
  langs: "lang",
  years: "year",
  availability: "availability",
};

const MAX_SELECTED_PER_DIMENSION = 8;
const MAX_LISTED: Record<FacetDimension, number> = {
  types: 7,
  classes: 11,
  subjects: 20,
  langs: 10,
  // Every year, not the newest few: the page draws them as a histogram.
  years: 120,
  availability: 8,
};

function norm(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function parseListParam(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const value = part.trim();
    const key = norm(value);
    if (!value || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= MAX_SELECTED_PER_DIMENSION) break;
  }
  return out;
}

export function parseFacetSelections(get: (key: string) => string | null): FacetSelections {
  return {
    types: parseListParam(get("types")),
    classes: parseListParam(get("class")),
    // `category` is the legacy alias for subject kept by older links/chips.
    subjects: parseListParam(get("subject") ?? get("category")),
    langs: parseListParam(get("lang")),
    years: parseListParam(get("year")),
    availability: parseListParam(get("availability")),
  };
}

export function hasAnySelection(selections: FacetSelections): boolean {
  return FACET_DIMENSIONS.some((dim) => selections[dim].length > 0);
}

export function hasNonTypeSelection(selections: FacetSelections): boolean {
  return FACET_DIMENSIONS.some((dim) => dim !== "types" && selections[dim].length > 0);
}

export function facetValueOf(row: FacetableRow, dim: FacetDimension): string | null {
  switch (dim) {
    case "types":
      return row.type || null;
    case "classes":
      return row.subjectClass ?? null;
    case "subjects":
      return row.subject ?? row.category ?? null;
    case "langs":
      return row.language ?? null;
    case "years":
      return row.year ? String(row.year) : null;
    case "availability":
      return row.availability ?? null;
  }
}

const YEAR_RANGE = /^(\d{4})-(\d{4})$/;

/** `2015-2023` as [2015, 2023], in either order; `null` for anything else. */
export function parseYearRange(value: string): [from: number, to: number] | null {
  const match = value.match(YEAR_RANGE);
  if (!match) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  return a <= b ? [a, b] : [b, a];
}

/** Whether `actual` (already normalised) is what the selection `wanted` asks for. */
function selects(dim: FacetDimension, wanted: string, actual: string): boolean {
  const range = dim === "years" ? parseYearRange(wanted) : null;
  if (range) return Number(actual) >= range[0] && Number(actual) <= range[1];
  return norm(wanted) === actual;
}

/**
 * AND across dimensions, OR within a dimension. `exclude` skips one dimension —
 * used when counting that dimension's own values, so selecting "Khmer" still
 * shows how many results "English" would add (standard faceted-search UX).
 */
export function matchesFacets(
  row: FacetableRow,
  selections: FacetSelections,
  exclude?: FacetDimension,
): boolean {
  for (const dim of FACET_DIMENSIONS) {
    if (dim === exclude) continue;
    const wanted = selections[dim];
    if (!wanted.length) continue;
    const actual = norm(facetValueOf(row, dim));
    if (!actual || !wanted.some((w) => selects(dim, w, actual))) return false;
  }
  return true;
}

export function buildFacetCounts(
  rows: FacetableRow[],
  selections: FacetSelections,
): SearchFacetCounts {
  const out = {} as SearchFacetCounts;
  for (const dim of FACET_DIMENSIONS) {
    const counts = new Map<string, { value: string; count: number }>();
    for (const row of rows) {
      if (!matchesFacets(row, selections, dim)) continue;
      const value = facetValueOf(row, dim);
      if (!value) continue;
      const key = norm(value);
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { value, count: 1 });
    }
    // Selected values always stay listed (even at count 0) so they can be unchecked.
    for (const sel of selections[dim]) {
      if (dim === "years" && parseYearRange(sel)) continue;
      if (!counts.has(norm(sel))) counts.set(norm(sel), { value: sel, count: 0 });
    }
    let list: FacetCount[] = [...counts.values()].map((c) => ({
      ...c,
      selected: selections[dim].some((sel) => selects(dim, sel, norm(c.value))),
    }));
    if (dim === "years") list.sort((a, b) => Number(b.value) - Number(a.value));
    else if (dim === "classes") list.sort((a, b) => compareSubjectClass(a.value, b.value));
    else list.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
    const cap = MAX_LISTED[dim];
    if (list.length > cap) {
      const kept = list.slice(0, cap);
      for (const item of list.slice(cap)) if (item.selected) kept.push(item);
      list = kept;
    }
    out[dim] = list;
  }
  return out;
}

/**
 * How many rows the other filters keep that carry no year. A year filter drops
 * every one of them, so the page says how many there are beside the slider.
 */
export function countWithoutYear(rows: FacetableRow[], selections: FacetSelections): number {
  return rows.filter((row) => !row.year && matchesFacets(row, selections, "years")).length;
}

/** Toggle `value` inside a comma-list param; returns null when the list empties. */
export function toggleListParam(current: string | null, value: string): string | null {
  const list = parseListParam(current);
  const key = norm(value);
  const next = list.some((v) => norm(v) === key)
    ? list.filter((v) => norm(v) !== key)
    : [...list, value];
  return next.length ? next.join(",") : null;
}
