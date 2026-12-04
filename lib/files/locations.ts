// lib/files/locations.ts
//
// The ONE reader of thesis and publication file addresses (option B, 0181).
//
// A thesis's `file_url` / `supplementary_files` / `content_hash` and a
// publication's `pdf_url` are storage addresses Zima serves without
// credentials. Since 0181 they live in research_report_locations and
// publication_locations, which only the service role can read. Public code
// asks the parent row's has_file / has_supplementary / has_pdf instead and
// never needs an address.
//
// Server code that DOES need the address — a route that streams the bytes, a
// cleanup that trashes the object, the indexer that extracts its text, the
// admin editor showing the current file — reads it here. Step 4 drops the
// address columns from the parent tables, so nothing may read them from
// there; lib/files/locations-boundary.test.ts holds every caller to that.
//
// A failed read THROWS. "The database did not answer" must never look like
// "this thesis has no file": the routes turn a throw into a 5xx, which a
// reader can retry, instead of a 404 that says the file does not exist.

import "server-only";

import { createServiceClient } from "@/lib/supabase/server";

export interface ThesisLocation {
  fileUrl: string | null;
  supplementaryFiles: unknown;
  contentHash: string | null;
}

type Db = ReturnType<typeof createServiceClient>;

const THESIS_COLUMNS = "research_report_id, file_url, supplementary_files, content_hash";

function toThesisLocation(row: {
  file_url?: string | null;
  supplementary_files?: unknown;
  content_hash?: string | null;
}): ThesisLocation {
  return {
    fileUrl: row.file_url ?? null,
    supplementaryFiles: row.supplementary_files ?? null,
    contentHash: row.content_hash ?? null,
  };
}

/** The addresses of one thesis, or null when it has no locations row. */
export async function getThesisLocation(id: string, db: Db = createServiceClient()): Promise<ThesisLocation | null> {
  const { data, error } = await db
    .from("research_report_locations")
    .select(THESIS_COLUMNS)
    .eq("research_report_id", id)
    .maybeSingle();
  if (error) throw new Error(`thesis location read failed: ${error.message}`);
  return data ? toThesisLocation(data) : null;
}

/** Addresses for many theses in one query, keyed by thesis id. */
export async function getThesisLocations(
  ids: readonly string[],
  db: Db = createServiceClient(),
): Promise<Map<string, ThesisLocation>> {
  const out = new Map<string, ThesisLocation>();
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return out;
  // Chunked: an .in() over thousands of uuids would overrun the URL budget.
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await db
      .from("research_report_locations")
      .select(THESIS_COLUMNS)
      .in("research_report_id", unique.slice(i, i + 200));
    if (error) throw new Error(`thesis locations read failed: ${error.message}`);
    for (const row of data ?? []) out.set(row.research_report_id as string, toThesisLocation(row));
  }
  return out;
}

/** Every thesis whose stored PDF is exactly this address. */
export async function thesisIdsByFileUrl(url: string, db: Db = createServiceClient()): Promise<string[]> {
  const { data, error } = await db
    .from("research_report_locations")
    .select("research_report_id")
    .eq("file_url", url);
  if (error) throw new Error(`thesis location lookup failed: ${error.message}`);
  return (data ?? []).map((r) => r.research_report_id as string);
}

/** Every thesis whose stored PDF has this content hash. */
export async function thesisIdsByContentHash(hash: string, db: Db = createServiceClient()): Promise<string[]> {
  const { data, error } = await db
    .from("research_report_locations")
    .select("research_report_id")
    .eq("content_hash", hash);
  if (error) throw new Error(`thesis location lookup failed: ${error.message}`);
  return (data ?? []).map((r) => r.research_report_id as string);
}

/**
 * A thesis that already holds a file with this content hash (excluding one
 * id), or null. Used by duplicate detection at upload time; one query through
 * the locations table's foreign key.
 */
export async function findThesisByContentHash(
  hash: string,
  excludeId?: string,
  db: Db = createServiceClient(),
): Promise<{ id: string; slug: string | null; title: string } | null> {
  let q = db
    .from("research_report_locations")
    .select("research_report_id, research_reports!inner(id, slug, title)")
    .eq("content_hash", hash)
    .limit(1);
  if (excludeId) q = q.neq("research_report_id", excludeId);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(`thesis content-hash lookup failed: ${error.message}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = (data as any)?.research_reports;
  return r ? { id: r.id as string, slug: (r.slug as string | null) ?? null, title: r.title as string } : null;
}

/** The hosted PDF address of one publication, or null. */
export async function getPublicationPdfUrl(id: string, db: Db = createServiceClient()): Promise<string | null> {
  const { data, error } = await db
    .from("publication_locations")
    .select("pdf_url")
    .eq("publication_id", id)
    .maybeSingle();
  if (error) throw new Error(`publication location read failed: ${error.message}`);
  return (data?.pdf_url as string | null | undefined) ?? null;
}

/** Hosted PDF addresses for many publications, keyed by publication id. */
export async function getPublicationPdfUrls(
  ids: readonly string[],
  db: Db = createServiceClient(),
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return out;
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await db
      .from("publication_locations")
      .select("publication_id, pdf_url")
      .in("publication_id", unique.slice(i, i + 200));
    if (error) throw new Error(`publication locations read failed: ${error.message}`);
    for (const row of data ?? []) out.set(row.publication_id as string, (row.pdf_url as string | null) ?? null);
  }
  return out;
}
