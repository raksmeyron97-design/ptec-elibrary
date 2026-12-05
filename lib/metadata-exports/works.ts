import "server-only";

// Server half of the metadata exports (roadmap Task 4): fetches and gates
// the rows that lib/metadata-exports/scholarly.ts formats.
//
// Gating — the authoritative-feed contract (docs/METADATA-EXPORTS.md):
//   books/theses:  is_published AND verified_at IS NOT NULL. Unverified
//                  records never appear in exports (they can still be cited
//                  from their landing page, which carries an "unverified"
//                  notice).
//   publications:  is_published only — the publication authoring workspace
//                  has its own mandatory review flow (publication_reviews),
//                  so a published publication has by definition been
//                  reviewed; the table has no verified_at column.
//
// Unlike OAI (whose harvest implies redistribution rights, hence its
// license allow-list), these exports carry *metadata only* — the same facts
// the public landing pages already serve — so license does not gate
// inclusion; it is exported as dc:rights for the consumer to evaluate.

import { createServiceClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/seo/site";
import { resolveBookAccess } from "@/lib/books/audience";
import {
  academicTextToPlainText,
  normalizePublicationReferences,
} from "@/lib/publications/citations";
import type { ScholarlyWork, ScholarlyWorkType } from "@/lib/metadata-exports/scholarly";
import { getOrgIdentity } from "@/lib/system-settings/config";
import { citationNames } from "@/lib/resources/contributor-identity";
import { articlePath } from "@/lib/journals/urls";

export const EXPORT_TYPES: Record<string, ScholarlyWorkType> = {
  books: "book",
  theses: "thesis",
  publications: "publication",
};

// Row mappers are pure and synchronous, so they leave `institution` null; the
// fetchers below stamp the PUBLISHED institution name onto every work. Keeping
// it out of the mappers is what stops a compiled-in name from leaking into
// BibTeX/RIS/CSV/Dublin-Core exports.

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

function yearFrom(...candidates: (string | null | undefined)[]): string | null {
  for (const c of candidates) {
    const match = typeof c === "string" ? c.match(/\b(1[89]|20)\d{2}\b/) : null;
    if (match) return match[0];
  }
  return null;
}

function dateFrom(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function strArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : [];
}

const BOOK_SELECT_BASE = `id, slug, title, description, language, published_at, created_at, tags, license,
  isbn, pages, verified_at, authors(name), categories(name), departments(name)`;
// allow_download (0131) and file_access (0151) suppress the file pointer for
// a read-online-only or catalogue-only book. Kept out of the base list and
// requested as optional extras, because a database without the columns would
// otherwise fail the whole export — and an OAI-PMH feed that errors is worse
// than one whose file pointers are stale.
//
// audience_scope (0187) as well: a members-only book advertises no file to
// any machine. Its fallback steps are below, one column at a time.
const BOOK_SELECT = `${BOOK_SELECT_BASE}, allow_download, file_access, audience_scope`;
const BOOK_SELECT_PRE_AUDIENCE = `${BOOK_SELECT_BASE}, allow_download, file_access`;

/** One resolver for the file pointer, so the feed and the route agree. */
function bookAccess(row: Row) {
  return resolveBookAccess({
    file_access: row.file_access as string | null | undefined,
    allow_download: row.allow_download as boolean | null | undefined,
    audience_scope: row.audience_scope as string | null | undefined,
    fileUrl: "present",
  });
}

function mapBook(row: Row): ScholarlyWork {
  const author = (Array.isArray(row.authors) ? row.authors[0]?.name : row.authors?.name)?.trim();
  return {
    type: "book",
    slug: row.slug,
    title: row.title,
    creators: author ? [author] : [],
    contributors: [],
    institution: null,
    department: row.departments?.name ?? null,
    program: null,
    date: dateFrom(row.published_at),
    year: yearFrom(row.published_at),
    language: row.language ?? null,
    abstract: row.description ?? null,
    keywords: [...new Set([row.categories?.name, ...strArray(row.tags)].filter(Boolean))] as string[],
    landingUrl: `${SITE_URL}/books/${row.slug}`,
    // A harvester takes fileUrl as "fetch and store the full text". Publishing
    // one for a read-online-only book (0131) or a catalogue-only one (0151)
    // would hand the file to every aggregator that reads this feed, which is
    // precisely what those settings withhold — and the gated route would
    // refuse them anyway. The landing URL and all descriptive metadata are
    // unaffected: the record stays harvestable, only the file pointer goes.
    fileUrl: bookAccess(row).canAdvertiseFile
      ? `${SITE_URL}/api/books/${row.slug}/download`
      : null,
    format: bookAccess(row).canAdvertiseFile ? "application/pdf" : null,
    doi: null,
    isbn: row.isbn ?? null,
    rights: row.license ?? null,
    journal: null,
    volume: null,
    issue: null,
    pageStart: null,
    pageEnd: null,
    modified: row.created_at ?? null,
    verifiedAt: row.verified_at ?? null,
  };
}

const THESIS_SELECT = `id, slug, title, abstract, author_names, advisor_name, language, subject,
  keywords, published_at, created_at, updated_at, license, doi, academic_year, program, faculty,
  has_file, verified_at, departments(name)`;

/**
 * Creator names for an exported record.
 *
 * This used to carry its own delimiter set, which made it a SIXTH definition
 * of "where does one name end" — and the only one that split on a bare comma
 * with no full-name guard, so a harvester received "Smith" and "John" as two
 * creators of one thesis. `citationNames()` is the shared rule: split where
 * every segment is a full name, otherwise emit the byline as one creator.
 *
 * Khmer "និង" (and) is not in the shared delimiter set and is therefore no
 * longer split on. That is deliberate rather than an oversight: the shared
 * splitter mirrors migration 0105's SQL, and a Khmer byline has no spaces to
 * verify the segments with, so splitting it invents names — the failure this
 * whole stack exists to stop. A Khmer byline is exported whole.
 */
function splitNames(raw: string | null | undefined): string[] {
  return citationNames(raw);
}

function mapThesis(row: Row): ScholarlyWork {
  return {
    type: "thesis",
    slug: row.slug,
    title: row.title,
    creators: splitNames(row.author_names),
    contributors: splitNames(row.advisor_name),
    institution: null,
    department: row.departments?.name ?? null,
    program: row.program ?? null,
    date: dateFrom(row.published_at),
    year: yearFrom(row.published_at, row.academic_year),
    language: row.language ?? null,
    abstract: row.abstract ?? null,
    keywords: [...new Set([row.subject, ...strArray(row.keywords)].filter(Boolean))] as string[],
    landingUrl: `${SITE_URL}/theses/${row.slug}`,
    fileUrl: row.has_file === true ? `${SITE_URL}/api/theses/${row.id}/download` : null,
    format: row.has_file === true ? "application/pdf" : null,
    doi: row.doi ?? null,
    isbn: null,
    rights: row.license ?? null,
    journal: null,
    volume: null,
    issue: null,
    pageStart: null,
    pageEnd: null,
    modified: row.updated_at ?? row.created_at ?? null,
    verifiedAt: row.verified_at ?? null,
  };
}

const PUBLICATION_SELECT = `id, slug, title, abstract, references, language, publication_date,
  published_at, created_at, updated_at, license, keywords, subjects, article_type, journal_name,
  volume, issue_no, page_start, page_end, doi, has_pdf,
  publication_authorships(author_order, publication_authors(full_name))`;

function publicationCreators(row: Row): string[] {
  const authorships = Array.isArray(row.publication_authorships) ? row.publication_authorships : [];
  return authorships
    .slice()
    .sort((a: Row, b: Row) => (a.author_order ?? 1) - (b.author_order ?? 1))
    .map((a: Row) => (Array.isArray(a.publication_authors) ? a.publication_authors[0] : a.publication_authors))
    .map((author: Row) => author?.full_name?.trim())
    .filter(Boolean);
}

function mapPublication(row: Row): ScholarlyWork {
  return {
    type: "publication",
    slug: row.slug,
    title: row.title,
    creators: publicationCreators(row),
    contributors: [],
    institution: null,
    department: null,
    program: null,
    date: dateFrom(row.publication_date ?? row.published_at),
    year: yearFrom(row.publication_date, row.published_at),
    language: row.language ?? null,
    abstract:
      academicTextToPlainText(row.abstract, normalizePublicationReferences(row.references)) || null,
    keywords: [...new Set([...strArray(row.keywords), ...strArray(row.subjects)])],
    landingUrl: `${SITE_URL}${articlePath(row.slug)}`,
    fileUrl: row.has_pdf === true ? `${SITE_URL}${articlePath(row.slug)}` : null,
    format: row.has_pdf === true ? "application/pdf" : null,
    doi: row.doi ?? null,
    isbn: null,
    rights: row.license ?? null,
    journal: row.journal_name ?? null,
    volume: row.volume ?? null,
    issue: row.issue_no ?? null,
    pageStart: row.page_start ?? null,
    pageEnd: row.page_end ?? null,
    modified: row.updated_at ?? row.created_at ?? null,
    verifiedAt: row.published_at ?? row.created_at ?? null, // reviewed via publication workspace
  };
}

const TABLE_FOR: Record<
  ScholarlyWorkType,
  { table: string; select: string; fallbackSelects?: readonly string[]; map: (r: Row) => ScholarlyWork; verifiedColumn: boolean }
> = {
  // Each fallback drops one column, tried only while the database says a
  // column is MISSING (0187, then 0131/0151).
  book: { table: "books", select: BOOK_SELECT, fallbackSelects: [BOOK_SELECT_PRE_AUDIENCE, BOOK_SELECT_BASE], map: mapBook, verifiedColumn: true },
  thesis: { table: "research_reports", select: THESIS_SELECT, map: mapThesis, verifiedColumn: true },
  publication: { table: "publications", select: PUBLICATION_SELECT, map: mapPublication, verifiedColumn: false },
};

/** A PostgREST "column does not exist" — the shape a not-yet-applied migration
 *  takes. Anything else is a real failure and must keep throwing. */
function isUnknownColumn(error: { code?: string } | null): boolean {
  return error?.code === "42703" || error?.code === "PGRST204";
}

export interface WorksPage {
  works: ScholarlyWork[];
  total: number;
}

/** Paginated, verified-only export page (deterministic slug ordering). */
export async function fetchExportWorks(
  type: ScholarlyWorkType,
  page: number,
  pageSize: number,
): Promise<WorksPage> {
  const spec = TABLE_FOR[type];
  const db = createServiceClient();
  const from = (page - 1) * pageSize;

  const build = (columns: string) => {
    let query = db
      .from(spec.table)
      .select(columns, { count: "exact" })
      .eq("is_published", true)
      .order("slug", { ascending: true })
      .range(from, from + pageSize - 1);
    if (spec.verifiedColumn) query = query.not("verified_at", "is", null);
    return query;
  };

  const [first, org] = await Promise.all([build(spec.select), getOrgIdentity()]);
  let { data, error, count } = first;
  for (const fallback of spec.fallbackSelects ?? []) {
    if (!(error && isUnknownColumn(error))) break;
    ({ data, error, count } = await build(fallback));
  }
  if (error) throw new Error(`[export] ${spec.table} query failed: ${error.message}`);
  const works = (data ?? []).map(spec.map).map((w) => ({ ...w, institution: org.siteName }));
  return { works, total: count ?? 0 };
}

/** Single verified work by slug; null when absent, unpublished, or unverified. */
export async function fetchExportWork(
  type: ScholarlyWorkType,
  slug: string,
): Promise<ScholarlyWork | null> {
  const spec = TABLE_FOR[type];
  const db = createServiceClient();

  const build = (columns: string) => {
    let query = db.from(spec.table).select(columns).eq("slug", slug).eq("is_published", true);
    if (spec.verifiedColumn) query = query.not("verified_at", "is", null);
    return query.maybeSingle();
  };

  const [first, org] = await Promise.all([build(spec.select), getOrgIdentity()]);
  let { data, error } = first;
  for (const fallback of spec.fallbackSelects ?? []) {
    if (!(error && isUnknownColumn(error))) break;
    ({ data, error } = await build(fallback));
  }
  if (error) throw new Error(`[export] ${spec.table} lookup failed: ${error.message}`);
  return data ? { ...spec.map(data), institution: org.siteName } : null;
}
