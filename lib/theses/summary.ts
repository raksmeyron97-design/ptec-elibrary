/**
 * Pure helpers for the /theses/summary index page.
 *
 * Everything here is deliberately side-effect free (no Supabase, no next/*)
 * so the search / sort / group / pagination behaviour is unit-testable with
 * plain fixtures — see lib/theses/summary.test.ts.
 */
import {
  getDepartment,
  getKeywords,
  getPublicationDate,
  type ResearchReport,
} from "@/lib/theses/report-fields";

// ── Sorting ──────────────────────────────────────────────────────────────────

export const SUMMARY_SORTS = [
  "newest",
  "oldest",
  "views",
  "downloads",
  "title",
  "author",
] as const;

export type SummarySort = (typeof SUMMARY_SORTS)[number];

export function resolveSummarySort(raw: string | undefined): SummarySort {
  return (SUMMARY_SORTS as readonly string[]).includes(raw ?? "")
    ? (raw as SummarySort)
    : "newest";
}

const collator = new Intl.Collator(["km", "en"], { sensitivity: "base", numeric: true });

const ENTRY_SORTERS: Record<SummarySort, (a: ResearchReport, b: ResearchReport) => number> = {
  newest: (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  oldest: (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  views: (a, b) => (b.view_count || 0) - (a.view_count || 0),
  downloads: (a, b) => (b.download_count || 0) - (a.download_count || 0),
  title: (a, b) => collator.compare(String(a.title ?? ""), String(b.title ?? "")),
  author: (a, b) => collator.compare(String(a.author_names ?? ""), String(b.author_names ?? "")),
};

// ── Filtering ────────────────────────────────────────────────────────────────

export interface SummaryFilters {
  q?: string;
  year?: string;
  cohort?: string;
  program?: string;
  hasPdf?: boolean;
}

function normalize(value: unknown): string {
  return String(value ?? "").toLowerCase();
}

/** Case-insensitive match across every user-visible thesis field. */
export function matchesQuery(report: ResearchReport, q: string): boolean {
  const needle = normalize(q).trim();
  if (!needle) return true;
  const haystack = [
    report.title,
    report.author_names,
    report.advisor_name,
    report.abstract,
    report.program,
    report.faculty,
    report.subject,
    report.academic_year,
    getDepartment(report),
    ...getKeywords(report),
  ]
    .map(normalize)
    .join(" \u0000 ");
  // Every whitespace-separated token must appear somewhere (order-free).
  return needle.split(/\s+/).every((token) => haystack.includes(token));
}

export function filterReports(
  reports: ResearchReport[],
  filters: SummaryFilters,
): ResearchReport[] {
  return reports.filter((r) => {
    if (filters.year && (r.academic_year ?? "") !== filters.year) return false;
    if (filters.cohort && String(r.cohort ?? "") !== filters.cohort) return false;
    if (filters.program && (r.program ?? "") !== filters.program) return false;
    if (filters.hasPdf && r.has_file !== true) return false;
    if (filters.q && !matchesQuery(r, filters.q)) return false;
    return true;
  });
}

// ── Grouping (year → cohort) + flat ordering for pagination ─────────────────

export interface SummaryEntry {
  report: ResearchReport;
  year: string | null;
  cohort: string | null;
  /** 1-based position within its (year, cohort) group — used for <ol start>. */
  ordinal: number;
}

/**
 * Orders the whole filtered set as it will be displayed: years descending
 * (ascending for the "oldest" sort), cohorts ascending within a year, and the
 * selected entry sort within each cohort. Rows without a year/cohort sink to
 * the end of their level. The result is flat so it can be sliced for
 * pagination, but entries of the same group are always contiguous.
 */
export function buildSummaryIndex(
  reports: ResearchReport[],
  sort: SummarySort,
): SummaryEntry[] {
  const byYear = new Map<string, Map<string, ResearchReport[]>>();
  for (const r of reports) {
    const year = r.academic_year ? String(r.academic_year) : "";
    const cohort = r.cohort != null && r.cohort !== "" ? String(r.cohort) : "";
    const cohorts = byYear.get(year) ?? new Map<string, ResearchReport[]>();
    const list = cohorts.get(cohort) ?? [];
    list.push(r);
    cohorts.set(cohort, list);
    byYear.set(year, cohorts);
  }

  const yearAsc = sort === "oldest";
  const years = [...byYear.keys()].sort((a, b) => {
    if (a === "") return 1; // unknown year last
    if (b === "") return -1;
    return yearAsc ? collator.compare(a, b) : collator.compare(b, a);
  });

  const entries: SummaryEntry[] = [];
  for (const year of years) {
    const cohorts = [...byYear.get(year)!.keys()].sort((a, b) => {
      if (a === "") return 1; // unknown cohort last
      if (b === "") return -1;
      return collator.compare(a, b);
    });
    for (const cohort of cohorts) {
      const items = [...byYear.get(year)!.get(cohort)!].sort(ENTRY_SORTERS[sort]);
      items.forEach((report, i) => {
        entries.push({
          report,
          year: year || null,
          cohort: cohort || null,
          ordinal: i + 1,
        });
      });
    }
  }
  return entries;
}

// ── Pagination + regrouping of the current slice ─────────────────────────────

export interface SummaryPage {
  page: number;
  totalPages: number;
  total: number;
  entries: SummaryEntry[];
}

export function paginateSummary(
  entries: SummaryEntry[],
  rawPage: number,
  pageSize: number,
): SummaryPage {
  const total = entries.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(rawPage) || 1), totalPages);
  return {
    page,
    totalPages,
    total,
    entries: entries.slice((page - 1) * pageSize, page * pageSize),
  };
}

export interface SummaryGroup {
  year: string | null;
  cohorts: {
    cohort: string | null;
    /** <ol start> value so numbering survives group splits across pages. */
    start: number;
    items: SummaryEntry[];
  }[];
}

/** Regroups a page slice into contiguous year → cohort sections for display. */
export function regroupEntries(entries: SummaryEntry[]): SummaryGroup[] {
  const groups: SummaryGroup[] = [];
  for (const entry of entries) {
    let yearGroup = groups[groups.length - 1];
    if (!yearGroup || yearGroup.year !== entry.year) {
      yearGroup = { year: entry.year, cohorts: [] };
      groups.push(yearGroup);
    }
    let cohortGroup = yearGroup.cohorts[yearGroup.cohorts.length - 1];
    if (!cohortGroup || cohortGroup.cohort !== entry.cohort) {
      cohortGroup = { cohort: entry.cohort, start: entry.ordinal, items: [] };
      yearGroup.cohorts.push(cohortGroup);
    }
    cohortGroup.items.push(entry);
  }
  return groups;
}

// ── Header statistics ────────────────────────────────────────────────────────

export interface SummaryStats {
  total: number;
  yearCount: number;
  programCount: number;
  /** ISO timestamp of the most recently added thesis, or null when empty. */
  latest: string | null;
}

export function computeSummaryStats(reports: ResearchReport[]): SummaryStats {
  const years = new Set<string>();
  const programs = new Set<string>();
  let latest: string | null = null;
  for (const r of reports) {
    if (r.academic_year) years.add(String(r.academic_year));
    const program = r.program || getDepartment(r);
    if (program) programs.add(String(program));
    const added = getPublicationDate(r);
    if (added && (!latest || new Date(added) > new Date(latest))) latest = String(added);
  }
  return {
    total: reports.length,
    yearCount: years.size,
    programCount: programs.size,
    latest,
  };
}

// ── Facet options ────────────────────────────────────────────────────────────

export function distinctYears(reports: ResearchReport[]): string[] {
  return [...new Set(reports.map((r) => r.academic_year).filter(Boolean).map(String))].sort(
    (a, b) => collator.compare(b, a),
  );
}

export function distinctCohorts(reports: ResearchReport[]): string[] {
  return [
    ...new Set(
      reports.map((r) => (r.cohort != null && r.cohort !== "" ? String(r.cohort) : null)).filter(
        (v): v is string => v !== null,
      ),
    ),
  ].sort((a, b) => collator.compare(a, b));
}

export function distinctPrograms(reports: ResearchReport[]): string[] {
  return [...new Set(reports.map((r) => r.program).filter(Boolean).map(String))].sort((a, b) =>
    collator.compare(a, b),
  );
}

// ── Program labels (never show raw DB codes like "primary") ─────────────────

export interface ProgramLabelSource {
  code: string;
  name_en: string;
  name_km: string;
}

/** "lower_secondary" → "Lower Secondary" — last-resort humanisation. */
export function humanizeCode(code: string): string {
  return code
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function programLabel(
  code: string | null | undefined,
  programs: ProgramLabelSource[],
  locale: string,
): string | null {
  if (!code) return null;
  const match = programs.find((p) => p.code === code);
  if (match) return (locale === "km" ? match.name_km : match.name_en) || match.name_en;
  return humanizeCode(String(code));
}

/**
 * Resolves a department/faculty value for display. DB rows can hold either a
 * human name (from the departments join) or a raw faculty code such as
 * "primary" / "lower_secondary" — codes are mapped through the
 * research_faculties lookup, and code-shaped leftovers are humanised so raw
 * DB values never reach the UI.
 */
export function departmentLabel(
  raw: string | null | undefined,
  faculties: ProgramLabelSource[],
  locale: string,
): string | null {
  if (!raw) return null;
  const match = faculties.find((f) => f.code === raw);
  if (match) return (locale === "km" ? match.name_km : match.name_en) || match.name_en;
  return /^[a-z][a-z0-9_]*$/.test(raw) ? humanizeCode(raw) : raw;
}
