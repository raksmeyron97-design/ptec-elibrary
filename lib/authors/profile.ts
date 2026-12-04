// lib/authors/profile.ts
//
// Server-only fetch for /authors/[slug]. Pure derivations live in
// lib/authors/stats.ts; the shapes live in lib/authors/types.ts.
//
// WHAT CHANGED AND WHY
//
// The previous resolver pulled up to 1,000 `authors` rows and 1,000
// `publication_authors` rows on every request and ran slugify() over both in
// JavaScript to find one person — an unindexed full scan of two tables to
// answer "who is this slug?". It then found that person's work with
// `ilike '%<name>%'` against every author-name string in the library,
// INCLUDING publications, which have had a real foreign key
// (publication_authorships.author_id) since 0052. So a publication by
// "Sok Dara" was matched by substring, and an author named "Sok" collected
// every work by "Sok Dara", "Sok Nara" and "Sok Pisey" as if they were theirs.
//
// This version:
//   * resolves the person by the indexed `slug` column added in 0125, with the
//     old scan kept ONLY as a fallback for a row the backfill did not reach;
//   * reads publications and e-books through their foreign keys;
//   * still has to use ilike for theses and the physical catalog, whose author
//     columns are genuinely free text — but re-checks every candidate with
//     parseAuthorNames() so a substring match cannot survive as a real one.

import "server-only";

import { createServiceClient } from "@/lib/supabase/server";
import { chunked, pagedScan } from "@/lib/db/paged-scan";
import { slugify } from "@/lib/books";
import { parseAuthorNames } from "@/lib/resources/author-names";
import { resolveDownloadAccess } from "@/lib/publications/access";
import { yearOf, sortWorks } from "@/lib/authors/stats";
import {
  canonicalWorkRefs,
  contributorRecordsForAuthor,
  refsByType,
  type AuthorContributorRecord,
} from "@/lib/authors/canonical-works";
import { kindOfCanonicalRow } from "@/lib/resources/contributor-view";
import type { ContributorKind } from "@/lib/resources/contributor-identity";
import type { OrgIdentity } from "@/lib/system-settings/org-identity";
import type { AuthorProfile, AuthorWork } from "@/lib/authors/types";
import { articlePath } from "@/lib/journals/urls";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * How many works of each kind a profile page will show.
 *
 * 120 rather than 60 because the cap was sized for people and this library has
 * one INSTITUTIONAL author: ក្រសួងអប់រំ យុវជន និងកីឡា (MoEYS) has 93 published
 * books where no other author has more than 10. At 60 the page showed 70 of
 * them and 23 had no author path at all — six of those fell to click depth
 * 6–10, reachable only by stepping through /books pagination
 * (docs/SEO-3.3-FINAL-REPORT.md §4.3).
 *
 * 70, not 60, because the cap is applied PER LEG before the union: the
 * canonical leg (resource_contributors) and the legacy leg (books.author_id)
 * each return up to this many in different orders, and dedupeWorks() unions
 * them. So the constant has never meant "works shown". At 120 both legs are
 * complete for every author in the collection, which makes the distinction
 * moot at this scale — but it is why raising it to exactly 93 would have been
 * a coincidence rather than a fix.
 *
 * Keyed on COUNT, deliberately not on the author being an organisation. The
 * invariant worth holding is that no author page hides works that exist; a
 * person with 93 books would be equally broken. It also could not have been
 * keyed on type: `authors` has no type column, and this author's canonical
 * `contributors` row says `contributor_type = 'person'` because that is the
 * 0105 backfill DEFAULT, which the 3.2 contract explicitly does not believe.
 *
 * Cost, measured on production: ~251 bytes gzipped per work, so MoEYS grows
 * 79.6 KB → ~85.4 KB (+7%). Recurrence is detected by
 * scripts/audit-crawl-depth.ts — a truncated works list costs books their
 * author path, which is exactly what it measures.
 */
const PER_TYPE_LIMIT = 5000;

/**
 * Ceiling on the identity SCANS — the fallback that resolves a slug by
 * re-slugifying every name, for the pre-0125 rows that have no `slug` column.
 *
 * It replaces a `.limit(2000)` that PostgREST silently clipped to 1000. Those
 * scans were the difference between "this URL used to work" and a 404: an
 * author beyond the cut could not be resolved by any route.
 */
const IDENTITY_SCAN_CAP = 50_000;

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Is `name` one of the people listed in a free-text byline?
 *
 * `ilike '%Sok%'` is the only filter Postgres can apply to a text column, so
 * the database hands back candidates; this decides. Comparison is on the
 * casefolded whole name, which is why "Sok" no longer claims "Sok Dara"'s
 * thesis. parseAuthorNames() is the same splitter migration 0105's contributor
 * backfill uses, so app and backfill agree on where one name ends.
 */
function bylineNames(raw: string | null | undefined): string[] {
  return parseAuthorNames(raw).map((n) => n.toLowerCase());
}

function isNamedIn(raw: string | null | undefined, names: string[]): boolean {
  const listed = bylineNames(raw);
  return names.some((n) => listed.includes(n));
}

/** Every alias this person is known by, casefolded, for free-text matching. */
function aliasesOf(name: string, nameKm: string | null): string[] {
  return [name, nameKm]
    .map((n) => n?.trim().toLowerCase())
    .filter((n): n is string => !!n);
}

// ── Identity lookup ──────────────────────────────────────────────────────────

type AuthorRecord = {
  id: string;
  full_name: string;
  full_name_km: string | null;
  orcid: string | null;
  bio: string | null;
  bio_km: string | null;
  photo_url: string | null;
  slug: string | null;
  position_title: string | null;
  affiliation_name: string | null;
  website_url: string | null;
  google_scholar_url: string | null;
  research_gate_url: string | null;
  research_interests: string[] | null;
  is_published: boolean | null;
  /** 0162; absent on an older database. */
  is_ptec_staff?: boolean | null;
};

const AUTHOR_SELECT =
  "id, full_name, full_name_km, orcid, bio, bio_km, photo_url, slug, position_title, " +
  "affiliation_name, website_url, google_scholar_url, research_gate_url, " +
  "research_interests, is_published";

/** Is this PostgREST error "a column in the select does not exist"? */
function isMissingColumn(error: { code?: string } | null | undefined): boolean {
  return error?.code === "42703" || error?.code === "PGRST204";
}

/**
 * Find the academic profile record for a slug.
 *
 * Indexed lookup first. The scan fallback exists because the 0125 backfill
 * derives slugs in SQL while the app derives them in JS, and the two character
 * classes are close but not provably identical — a divergence must degrade to
 * "slower but correct", never to a 404 on a URL that used to work.
 */
async function findPublicationAuthor(
  supabase: ReturnType<typeof createServiceClient>,
  slug: string,
): Promise<AuthorRecord | null> {
  // The double cast is unavoidable: the Supabase client has no generated
  // schema type in this repo, so it infers a select naming 0125's columns as
  // an error shape until the migration is applied. The runtime already handles
  // the "column missing" case — that is what the scan fallback below is.
  // 0162's column first, the 0125 select as the retry: naming a column the
  // database does not have yet fails the whole read, and a failed read here
  // is a 404 for every academic profile during a deploy window.
  const withStaff = await supabase
    .from("publication_authors")
    .select(`${AUTHOR_SELECT}, is_ptec_staff`)
    .eq("slug", slug)
    .maybeSingle();
  const { data: bySlug } = isMissingColumn(withStaff.error)
    ? await supabase.from("publication_authors").select(AUTHOR_SELECT).eq("slug", slug).maybeSingle()
    : withStaff;
  if (bySlug) return bySlug as unknown as AuthorRecord;

  const { data: all } = await pagedScan<unknown>(
    (from, to) =>
      supabase
        .from("publication_authors")
        .select(AUTHOR_SELECT)
        .order("id", { ascending: true })
        .range(from, to),
    IDENTITY_SCAN_CAP,
  );
  return (
    (all as unknown as AuthorRecord[]).find(
      (a) =>
        slugify(a.full_name) === slug ||
        (a.full_name_km ? slugify(a.full_name_km) === slug : false),
    ) ?? null
  );
}

type BookAuthorRecord = {
  id: string;
  name: string;
  bio: string | null;
  photo_url: string | null;
  // 0162; absent on an older database.
  bio_km?: string | null;
  bio_status?: string | null;
  affiliation?: string | null;
  position_title?: string | null;
  orcid?: string | null;
  scholar_url?: string | null;
  is_ptec_staff?: boolean | null;
};

const BOOK_AUTHOR_SELECT =
  "id, name, bio, photo_url, bio_km, bio_status, affiliation, position_title, orcid, scholar_url, is_ptec_staff";

async function findBookAuthor(
  supabase: ReturnType<typeof createServiceClient>,
  slug: string,
): Promise<BookAuthorRecord | null> {
  // 0162's columns first, the old select as the retry (see above).
  const full = await supabase.from("authors").select(BOOK_AUTHOR_SELECT).eq("slug", slug).maybeSingle();
  const { data: bySlug } = isMissingColumn(full.error)
    ? await supabase.from("authors").select("id, name, bio, photo_url").eq("slug", slug).maybeSingle()
    : full;
  if (bySlug) return bySlug as BookAuthorRecord;

  const { data: all } = await pagedScan<BookAuthorRecord>(
    (from, to) =>
      supabase
        .from("authors")
        .select("id, name, bio, photo_url")
        .order("id", { ascending: true })
        .range(from, to),
    IDENTITY_SCAN_CAP,
  );
  return all.find((a) => slugify(a.name) === slug) ?? null;
}

// ── Reading a named set of rows ──────────────────────────────────────────────

/**
 * Rows of `table` named by id, published only.
 *
 * `.in("id", ids)` LOOKS bounded — you named the rows you want — which is
 * exactly why its clipping is invisible: PostgREST caps the RESPONSE at 1000
 * rows, so asking for an author's 1,037 canonical credits by id returns 1,000
 * of them and the page renders that as their complete works. The ids are split
 * into batches no single response can reach.
 */
async function publishedRowsByIds(
  supabase: ReturnType<typeof createServiceClient>,
  table: string,
  columns: string,
  ids: readonly string[],
): Promise<any[]> {
  const batches = chunked(ids.slice(0, PER_TYPE_LIMIT));
  const results = await Promise.all(
    batches.map((batch) =>
      supabase.from(table).select(columns).in("id", batch).eq("is_published", true),
    ),
  );
  return results.flatMap((r) => (r.data ?? []) as any[]);
}

/** Bylines for a page of publications, batched for the same reason. */
async function bylinesById(
  supabase: ReturnType<typeof createServiceClient>,
  ids: readonly string[],
): Promise<Map<string, string | null>> {
  const results = await Promise.all(
    chunked(ids).map((batch) =>
      supabase.from("publications_with_stats").select("id, author_names").in("id", batch),
    ),
  );
  return new Map<string, string | null>(
    results
      .flatMap((r) => (r.data ?? []) as any[])
      .map((b) => [b.id as string, (b.author_names ?? null) as string | null]),
  );
}

// ── Works ────────────────────────────────────────────────────────────────────

async function publicationWorks(
  supabase: ReturnType<typeof createServiceClient>,
  authorId: string,
): Promise<AuthorWork[]> {
  // The join the old ilike was standing in for. `!inner` keeps the filter on
  // the link row, so this is one round trip, not one per publication.
  const { data } = await pagedScan<any>(
    (from, to) =>
      supabase
        .from("publications")
        .select(
          "id, slug, title, title_km, abstract, journal_name, doi, cover_url, has_pdf, " +
            "publication_date, published_at, publisher, license, allow_download, " +
            "fulltext_redistributable, publication_authorships!inner(author_id)",
        )
        .eq("publication_authorships.author_id", authorId)
        .eq("is_published", true)
        .order("id", { ascending: true })
        .range(from, to),
    PER_TYPE_LIMIT,
  );

  const rows = data;
  if (rows.length === 0) return [];

  // One extra query for every byline on the page, rather than one per row.
  const bylineFor = await bylinesById(supabase, rows.map((r) => r.id));

  return rows.map((row) => ({
    id: row.id,
    type: "publication" as const,
    title: row.title,
    href: articlePath(row.slug),
    excerpt: clean(row.abstract),
    year: yearOf(row.publication_date ?? row.published_at),
    venue: clean(row.journal_name),
    byline: bylineFor.get(row.id) ?? null,
    doi: clean(row.doi),
    coverUrl: clean(row.cover_url),
    downloadable: resolveDownloadAccess({
      slug: row.slug,
      title: row.title,
      publisher: row.publisher ?? null,
      license: row.license ?? null,
      allow_download: row.allow_download,
      fulltext_redistributable: row.fulltext_redistributable,
      has_pdf: row.has_pdf,
    }).canDownload,
  }));
}

async function bookWorks(
  supabase: ReturnType<typeof createServiceClient>,
  bookAuthorId: string,
): Promise<AuthorWork[]> {
  // `download_count` is the display order and is NOT unique — many books share
  // a count, and most share zero. A sweep whose last ORDER BY term ties can
  // hand one row to two pages or to neither, so `id` breaks it. This is the
  // author page's own truncation: MoEYS's page stopped at "1000 works shown"
  // of 1,037 because PER_TYPE_LIMIT is applied by a server that clips at 1000.
  const { data } = await pagedScan<any>(
    (from, to) =>
      supabase
        .from("books")
        .select("id, slug, title, description, cover_url, published_at, created_at")
        .eq("author_id", bookAuthorId)
        .eq("is_published", true)
        .order("download_count", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    PER_TYPE_LIMIT,
  );

  return data.map((row) => ({
    id: row.id,
    type: "ebook" as const,
    title: row.title,
    href: `/books/${row.slug}`,
    excerpt: clean(row.description),
    year: yearOf(row.published_at ?? row.created_at),
    venue: null,
    byline: null,
    doi: null,
    coverUrl: clean(row.cover_url),
    // Every published e-book in the library is downloadable; the per-record
    // policy switch is a publications concept.
    downloadable: true,
  }));
}

async function thesisWorks(
  supabase: ReturnType<typeof createServiceClient>,
  aliases: string[],
): Promise<AuthorWork[]> {
  if (aliases.length === 0) return [];
  // Widen with ilike (all Postgres can do against a free-text column), then
  // narrow with an exact name check below.
  const { data } = await pagedScan<any>(
    (from, to) =>
      supabase
        .from("research_reports")
        .select("id, slug, title, abstract, author_names, cover_url, doi, published_at, created_at, faculty, has_file")
        .eq("is_published", true)
        .or(aliases.map((a) => `author_names.ilike.%${a}%`).join(","))
        .order("id", { ascending: true })
        .range(from, to),
    PER_TYPE_LIMIT * 2,
  );

  return data
    .filter((row) => isNamedIn(row.author_names, aliases))
    .slice(0, PER_TYPE_LIMIT)
    .map((row) => ({
      id: row.id,
      type: "thesis" as const,
      title: row.title,
      href: `/theses/${row.slug ?? row.id}`,
      excerpt: clean(row.abstract),
      year: yearOf(row.published_at ?? row.created_at),
      venue: clean(row.faculty),
      byline: clean(row.author_names),
      doi: clean(row.doi),
      coverUrl: clean(row.cover_url),
      downloadable: row.has_file === true,
    }));
}

/**
 * Published theses that name this person as advisor or co-advisor, for a PTEC
 * staff page (Phase 2.6). The same widen-then-narrow rule as `thesisWorks`:
 * `ilike` finds candidates, an exact name match decides, so "Sok" never
 * claims theses advised by "Sok Dara".
 */
async function advisedThesisWorks(
  supabase: ReturnType<typeof createServiceClient>,
  aliases: string[],
): Promise<AuthorWork[]> {
  if (aliases.length === 0) return [];
  const { data, error } = await pagedScan<any>(
    (from, to) =>
      supabase
        .from("research_reports")
        .select("id, slug, title, abstract, author_names, advisor_name, co_advisor_name, published_at, created_at, faculty, has_file")
        .eq("is_published", true)
        .or(aliases.flatMap((a) => [`advisor_name.ilike.%${a}%`, `co_advisor_name.ilike.%${a}%`]).join(","))
        .order("id", { ascending: true })
        .range(from, to),
    PER_TYPE_LIMIT * 2,
  );
  if (error) return [];
  return data
    .filter((row) => isNamedIn(row.advisor_name, aliases) || isNamedIn(row.co_advisor_name, aliases))
    .slice(0, PER_TYPE_LIMIT)
    .map((row) => ({
      id: row.id,
      type: "thesis" as const,
      title: row.title,
      href: `/theses/${row.slug ?? row.id}`,
      excerpt: clean(row.abstract),
      year: yearOf(row.published_at ?? row.created_at),
      venue: clean(row.faculty),
      byline: clean(row.author_names),
      doi: null,
      coverUrl: null,
      downloadable: row.has_file === true,
    }));
}

async function catalogWorks(
  supabase: ReturnType<typeof createServiceClient>,
  aliases: string[],
): Promise<AuthorWork[]> {
  if (aliases.length === 0) return [];
  const { data } = await pagedScan<any>(
    (from, to) =>
      supabase
        .from("catalog_books")
        .select("id, slug, title, description, author, cover_url, year")
        .eq("is_active", true)
        .or(aliases.map((a) => `author.ilike.%${a}%`).join(","))
        .order("id", { ascending: true })
        .range(from, to),
    PER_TYPE_LIMIT * 2,
  );

  return data
    .filter((row) => isNamedIn(row.author, aliases))
    .slice(0, PER_TYPE_LIMIT)
    .map((row) => ({
      id: row.id,
      type: "catalog" as const,
      title: row.title,
      href: `/catalogs/${row.slug ?? row.id}`,
      excerpt: clean(row.description),
      year: typeof row.year === "number" ? row.year : null,
      venue: null,
      byline: clean(row.author),
      doi: null,
      coverUrl: clean(row.cover_url),
      // A physical book is borrowed at the desk, never downloaded.
      downloadable: false,
    }));
}

// ── Canonical works (§25) ────────────────────────────────────────────────────
//
// The same three record shapes, fetched by ID from the contributor graph
// instead of by name. One batched query per resource type — never one per
// work — and each mapper is the legacy leg's mapper applied to a different
// WHERE clause, so a canonical hit and a legacy hit render identically.

async function canonicalWorks(
  supabase: ReturnType<typeof createServiceClient>,
  records: readonly AuthorContributorRecord[],
): Promise<AuthorWork[]> {
  const contributorIds = records.map((r) => r.id);
  if (contributorIds.length === 0) return [];
  const refs = await canonicalWorkRefs(supabase, contributorIds);
  if (refs.length === 0) return [];
  const byType = refsByType(refs);

  const [books, theses, publications] = await Promise.all([
    byType.book.length > 0 ? canonicalBookWorks(supabase, byType.book) : Promise.resolve([]),
    byType.thesis.length > 0 ? canonicalThesisWorks(supabase, byType.thesis) : Promise.resolve([]),
    byType.publication.length > 0
      ? canonicalPublicationWorks(supabase, byType.publication)
      : Promise.resolve([]),
  ]);
  return [...publications, ...theses, ...books];
}

async function canonicalBookWorks(
  supabase: ReturnType<typeof createServiceClient>,
  ids: string[],
): Promise<AuthorWork[]> {
  const data = await publishedRowsByIds(
    supabase,
    "books",
    "id, slug, title, description, cover_url, published_at, created_at",
    ids,
  );
  return data.map((row) => ({
    id: row.id,
    type: "ebook" as const,
    title: row.title,
    href: `/books/${row.slug}`,
    excerpt: clean(row.description),
    year: yearOf(row.published_at ?? row.created_at),
    venue: null,
    byline: null,
    doi: null,
    coverUrl: clean(row.cover_url),
    downloadable: true,
  }));
}

async function canonicalThesisWorks(
  supabase: ReturnType<typeof createServiceClient>,
  ids: string[],
): Promise<AuthorWork[]> {
  const data = await publishedRowsByIds(
    supabase,
    "research_reports",
    "id, slug, title, abstract, author_names, cover_url, doi, published_at, created_at, faculty, has_file",
    ids,
  );
  return data.map((row) => ({
    id: row.id,
    type: "thesis" as const,
    title: row.title,
    href: `/theses/${row.slug ?? row.id}`,
    excerpt: clean(row.abstract),
    year: yearOf(row.published_at ?? row.created_at),
    venue: clean(row.faculty),
    byline: clean(row.author_names),
    doi: clean(row.doi),
    coverUrl: clean(row.cover_url),
    downloadable: row.has_file === true,
  }));
}

async function canonicalPublicationWorks(
  supabase: ReturnType<typeof createServiceClient>,
  ids: string[],
): Promise<AuthorWork[]> {
  // `author_names` is NOT a column on `publications` — it is an aggregate on
  // publications_with_stats (0114), and naming it here makes PostgREST reject
  // the whole query, which this fetcher would have reported as "no works".
  // Same two-step the legacy leg above uses: rows first, bylines in one
  // follow-up query for the whole page.
  const rows = await publishedRowsByIds(
    supabase,
    "publications",
    "id, slug, title, abstract, journal_name, doi, cover_url, has_pdf, " +
      "publication_date, published_at, publisher, license, allow_download, fulltext_redistributable",
    ids,
  );
  if (rows.length === 0) return [];

  const bylineFor = await bylinesById(supabase, rows.map((r) => r.id));

  return rows.map((row) => ({
    id: row.id,
    type: "publication" as const,
    title: row.title,
    href: articlePath(row.slug),
    excerpt: clean(row.abstract),
    year: yearOf(row.publication_date ?? row.published_at),
    venue: clean(row.journal_name),
    byline: clean(bylineFor.get(row.id) ?? null),
    doi: clean(row.doi),
    coverUrl: clean(row.cover_url),
    downloadable: resolveDownloadAccess({
      slug: row.slug,
      title: row.title,
      publisher: row.publisher ?? null,
      license: row.license ?? null,
      allow_download: row.allow_download,
      fulltext_redistributable: row.fulltext_redistributable,
      has_pdf: row.has_pdf,
    }).canDownload,
  }));
}

/**
 * One work per (type, id), whichever leg found it first.
 *
 * Canonical results are passed FIRST so a work the graph knows about keeps the
 * graph's record. Without this the union would list a multi-author book twice
 * on the one profile page the legacy `books.author_id` does reach.
 */
function dedupeWorks(...groups: AuthorWork[][]): AuthorWork[] {
  const seen = new Set<string>();
  const out: AuthorWork[] = [];
  for (const group of groups) {
    for (const work of group) {
      const key = `${work.type}:${work.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(work);
    }
  }
  return out;
}

/**
 * What the canonical graph says this author IS, or null when it has no record
 * of them.
 *
 * Null is not a failure and the caller must not treat it as one: it means the
 * page classifies the name itself, which is what `/authors/[slug]` did before
 * and is still the only evidence available for a person the graph has not
 * reached. Where records DO exist and disagree with each other, null is
 * returned too — a contributor filed as a person in one row and an
 * organisation in another is a data conflict for the audit to surface, not
 * something to resolve by picking the first row.
 *
 * It deliberately resolves NO `OrgIdentity` and therefore never answers
 * `institution`: this is a cookieless cached data loader, and institution
 * identity is a comparison against PUBLISHED SETTINGS that belongs at render
 * time, where the page has already resolved them. A caller must treat this as
 * a person-vs-organisation hint that REFINES the render-time answer, never as
 * a replacement for it — swapping those around is what published a second
 * institution node and a three-person Person name.
 */
function canonicalKindOf(
  records: readonly AuthorContributorRecord[],
  name: string,
  org?: OrgIdentity,
): ContributorKind | null {
  if (records.length === 0) return null;
  const kinds = new Set(
    records.map(
      (r) =>
        kindOfCanonicalRow(
          {
            contributorId: r.id,
            displayName: r.displayName || name,
            nameKm: r.nameKm,
            contributorType: r.contributorType,
            recordSource: r.recordSource,
            role: "author",
            sequence: 0,
          },
          org,
        ).kind,
    ),
  );
  return kinds.size === 1 ? [...kinds][0] : null;
}

// ── Entry point ──────────────────────────────────────────────────────────────

/**
 * Resolve everything /authors/[slug] renders, or null when the slug names
 * nobody. Returns null for an unpublished profile that has no works either —
 * see the note inline.
 */
export async function getAuthorProfile(slug: string): Promise<AuthorProfile | null> {
  const supabase = createServiceClient();

  const [academic, bookAuthor] = await Promise.all([
    findPublicationAuthor(supabase, slug),
    findBookAuthor(supabase, slug),
  ]);

  const name =
    clean(academic?.full_name) ??
    clean(bookAuthor?.name) ??
    clean(academic?.full_name_km) ??
    null;
  if (!name) return null;

  // is_published=false hides the PROFILE, not the person's work. A visitor who
  // follows a byline still gets a page — it just carries the name and the
  // works, with the biography, photo and external links withheld.
  const profileVisible = academic ? academic.is_published !== false : true;

  const aliases = aliasesOf(name, clean(academic?.full_name_km) ?? null);

  // The canonical contributor records for this person, resolved once. They
  // answer two questions the legacy tables cannot: which works credit them
  // (§25), and WHAT they are — `contributors.contributor_type` is a stored
  // fact where `/authors/[slug]` otherwise has only the name to go on (§13).
  const contributorRecords = await contributorRecordsForAuthor(supabase, {
    legacyAuthorId: bookAuthor?.id ?? null,
    legacyPublicationAuthorId: academic?.id ?? null,
    names: [name, clean(academic?.full_name_km) ?? ""].filter(Boolean),
  });

  const [canonical, publications, books, theses, catalog] = await Promise.all([
    // §25: the contributor graph, which is the only leg that can credit the
    // second and third author of a book — `books.author_id` is singular.
    canonicalWorks(supabase, contributorRecords),
    academic ? publicationWorks(supabase, academic.id) : Promise.resolve([]),
    bookAuthor ? bookWorks(supabase, bookAuthor.id) : Promise.resolve([]),
    thesisWorks(supabase, aliases),
    catalogWorks(supabase, aliases),
  ]);

  const interests = profileVisible ? (academic?.research_interests ?? []).filter(Boolean) : [];

  // Approval of a biography (Phase 2.6): a PUBLISHED academic profile is an
  // approved one — publishing it is how a librarian signs it off — and a book
  // author's needs bio_status = 'approved' (0162). Nothing else counts, so no
  // existing biography became "approved" by this change.
  const academicBio = profileVisible && (clean(academic?.bio) || clean(academic?.bio_km));
  const bookBio = bookAuthor?.bio_status === "approved" && (clean(bookAuthor?.bio) || clean(bookAuthor?.bio_km));
  const hasApprovedBio = Boolean(academicBio || bookBio);
  const isPtecStaff = academic?.is_ptec_staff === true || bookAuthor?.is_ptec_staff === true;
  const advisedTheses = isPtecStaff ? await advisedThesisWorks(supabase, aliases) : [];

  return {
    slug: academic?.slug ?? slug,
    name,
    nameKm: clean(academic?.full_name_km),
    photoUrl: profileVisible ? clean(academic?.photo_url) ?? clean(bookAuthor?.photo_url) : null,
    positionTitle: profileVisible ? clean(academic?.position_title) ?? clean(bookAuthor?.position_title) : null,
    affiliation: profileVisible ? clean(academic?.affiliation_name) ?? clean(bookAuthor?.affiliation) : null,
    bio: profileVisible ? clean(academic?.bio) ?? clean(bookAuthor?.bio) : null,
    bioKm: profileVisible ? clean(academic?.bio_km) ?? clean(bookAuthor?.bio_km) : null,
    researchInterests: interests,
    orcid: profileVisible ? clean(academic?.orcid) ?? clean(bookAuthor?.orcid) : null,
    websiteUrl: profileVisible ? clean(academic?.website_url) : null,
    googleScholarUrl: profileVisible ? clean(academic?.google_scholar_url) ?? clean(bookAuthor?.scholar_url) : null,
    researchGateUrl: profileVisible ? clean(academic?.research_gate_url) : null,
    contributorIds: contributorRecords.map((r) => r.id),
    contributorKind: canonicalKindOf(contributorRecords, name),
    works: sortWorks(dedupeWorks(canonical, publications, theses, books, catalog)),
    hasApprovedBio,
    isPtecStaff,
    advisedTheses: sortWorks(advisedTheses),
  };
}
