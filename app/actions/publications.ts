"use server";

import { createClient, createServiceClient } from "@/lib/supabase/server";
import {
  revalidateLocalizedPath as revalidatePath,
  revalidatePublication,
  revalidateAuthorProfile,
} from "@/lib/cache/revalidate";
import { after } from "next/server";
import { zimaDelete } from "@/lib/zima";
import { createAdminNotification } from "@/lib/admin-notifications";
import { requirePermission } from "@/lib/auth/requireAdmin";
import { logAdminAction } from "@/app/actions/audit";
import { indexPdfPagesSafe } from "@/lib/pdf-page-index";
import { entryClassForLog } from "@/lib/analytics/entry-class-server";
import { logContentView } from "@/lib/analytics/events";
import {
  notifyPublicationSubscribers,
  queuePublicationEmbedding,
} from "@/lib/publications/admin-side-effects";
import {
  mapRowToPublication,
  mapRowToFigure,
  PUBLICATION_DETAIL_SELECT,
  PUBLICATION_DETAIL_SELECT_LEGACY,
  PUBLICATION_PUBLIC_DETAIL_SELECT,
  PUBLICATION_PUBLIC_DETAIL_SELECT_LEGACY,
  publicAuthor,
  AUTHOR_SELECT_FULL,
  AUTHOR_SELECT_LEGACY,
  MAX_PUBLICATION_FIGURES,
  isMissingColumnError,
  type Publication,
  type PublicationAuthor,
  type PublicationAffiliation,
  type PublicationReference,
  type PublicationTocEntry,
  type PublicationFaq,
  type PublicationFigure,
} from "@/lib/publications";
import {
  upgradeLegacyCitationTokens,
  validatePublicationCitations,
} from "@/lib/publications/citations";
import { checkTables, mapRowToTable, type PublicationTable, type PublicationTableInput, type TableProblem } from "@/lib/publications/tables";
import { isValidOrcid, normalizeOrcid } from "@/lib/seo/identifiers";
import { safeExternalUrl } from "@/lib/authors/links";
import { slugify as slugifyValue } from "@/lib/book-utils";
import { getPublicationPdfUrl, setPublicationPdfUrl } from "@/lib/files/locations";

const REVALIDATE_PATHS = ["/admin/publications", "/publications"];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Forbidden";
}

/**
 * Live-availability probe for the slug field.
 *
 * Unlike posts/theses/catalogs — which de-duplicate with a numeric suffix — a
 * duplicate publication slug is rejected outright by the insert (23505), so
 * telling the author before they submit saves a round trip and a lost form.
 */
export async function checkPublicationSlugAvailable(
  slug: string,
  ignoreId?: string,
): Promise<boolean> {
  await requirePermission("publications", "read");
  const clean = slug.trim();
  if (!clean) return false;
  const supabase = createServiceClient();
  const { data } = await supabase.from("publications").select("id").eq("slug", clean).limit(1);
  return !(data ?? []).some((row: { id: string }) => row.id !== ignoreId);
}

/** Strip PostgREST filter metacharacters before building .or(...) strings. */
function sanitizeSearchTerm(input: string): string {
  return input
    .replace(/[%,()\\*]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

function revalidateAll(slug?: string | null) {
  // Central helper busts the publications + collection-stats tags, the
  // public listing/detail pages and the homepage; the loop keeps the
  // admin-side paths fresh.
  revalidatePublication(slug);
  REVALIDATE_PATHS.forEach((p) => revalidatePath(p));
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PublicationData {
  slug: string;
  title: string;
  title_km?: string | null;
  article_type?: string;
  journal_name?: string | null;
  volume?: string | null;
  issue_no?: string | null;
  page_start?: string | null;
  page_end?: string | null;
  article_no?: string | null;
  doi?: string | null;
  publication_date?: string | null;
  abstract?: string | null;
  abstract_km?: string | null;
  keywords?: string[];
  publisher?: string | null;
  isbn?: string | null;
  subjects?: string[];
  table_of_contents?: PublicationTocEntry[];
  learning_outcomes?: string[];
  faqs?: PublicationFaq[];
  license?: string | null;
  copyright?: string | null;
  language?: string;
  cover_url?: string | null;
  pdf_url?: string | null;
  /** The article's page at its publisher (0167); https only. Omitted → unchanged on update. */
  source_url?: string | null;
  references?: PublicationReference[];
  is_published?: boolean;
  /** Library-policy download switch (0125). Omitted → column default (true). */
  allow_download?: boolean;
  download_disabled_reason?: string | null;
}

// Server actions accept arbitrary JSON at runtime — whitelist columns so
// extra keys (view_count, created_by, embedding, …) can never reach the
// insert/update, and reject implausible publication dates.
const PUBLICATION_FIELDS = [
  "slug", "title", "title_km", "article_type", "journal_name", "volume",
  "issue_no", "page_start", "page_end", "article_no", "doi",
  "publication_date", "abstract", "abstract_km", "keywords", "publisher",
  "isbn", "subjects", "table_of_contents", "learning_outcomes", "faqs",
  "license", "copyright", "language", "cover_url", "source_url", "references",
  "is_published", "allow_download", "download_disabled_reason",
] as const satisfies readonly (keyof PublicationData)[];

function pickAuthorship(a: AuthorshipInput) {
  return {
    author_id: a.author_id,
    author_order: a.author_order,
    is_corresponding: a.is_corresponding,
    affiliation_ids: a.affiliation_ids,
  };
}

function pickFile(f: PublicationFileInput, index: number) {
  return {
    label: f.label,
    file_url: f.file_url,
    file_type: f.file_type ?? null,
    size_bytes: f.size_bytes ?? null,
    sort_order: f.sort_order ?? index,
  };
}

function sanitizePublicationData(formData: PublicationData): { data?: Partial<PublicationData>; error?: string } {
  const data: Record<string, unknown> = {};
  for (const key of PUBLICATION_FIELDS) {
    if (key in formData) data[key] = formData[key];
  }
  if (data.publication_date) {
    const year = new Date(String(data.publication_date)).getFullYear();
    const current = new Date().getFullYear();
    if (Number.isNaN(year) || year < 1900 || year > current + 1) {
      return { error: `Publication year must be between 1900 and ${current + 1}` };
    }
  }

  if (data.abstract != null && typeof data.abstract !== "string") {
    return { error: "The English abstract must be text." };
  }
  if (data.abstract_km != null && typeof data.abstract_km !== "string") {
    return { error: "The Khmer abstract must be text." };
  }

  const citationValidation = validatePublicationCitations(data.references ?? [], [
    { id: "abstract-en", text: data.abstract as string | null | undefined },
    { id: "abstract-km", text: data.abstract_km as string | null | undefined },
  ]);
  if (citationValidation.errors.length > 0) {
    return {
      error: citationValidation.errors.slice(0, 3).map((issue) => issue.message).join(" "),
    };
  }
  data.references = citationValidation.references;
  if (typeof data.abstract === "string") {
    data.abstract = upgradeLegacyCitationTokens(data.abstract, citationValidation.references);
  }
  if (typeof data.abstract_km === "string") {
    data.abstract_km = upgradeLegacyCitationTokens(data.abstract_km, citationValidation.references);
  }
  return { data: data as Partial<PublicationData> };
}

export interface AuthorshipInput {
  author_id: string;
  author_order: number;
  is_corresponding: boolean;
  affiliation_ids: string[];
}

export interface PublicationFileInput {
  label: string;
  file_url: string;
  file_type?: string | null;
  size_bytes?: number | null;
  sort_order?: number;
}

// ── Public queries ─────────────────────────────────────────────────────────────

export async function getPublications({
  q,
  keyword,
  year,
  language,
  articleType,
  publishedOnly = true,
}: {
  q?: string;
  keyword?: string;
  year?: string;
  language?: string;
  articleType?: string;
  publishedOnly?: boolean;
}) {
  const supabase = await createClient();

  let query = supabase
    .from("publications_with_stats")
    .select("*")
    .order("publication_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });

  if (publishedOnly) query = query.eq("is_published", true);
  if (keyword) query = query.contains("keywords", [keyword]);
  if (language) query = query.eq("language", language);
  if (articleType) query = query.eq("article_type", articleType);
  if (year) {
    query = query
      .gte("publication_date", `${year}-01-01`)
      .lte("publication_date", `${year}-12-31`);
  }
  if (q) {
    const term = sanitizeSearchTerm(q);
    if (term) {
      query = query.or(
        `title.ilike.%${term}%,title_km.ilike.%${term}%,abstract.ilike.%${term}%,author_names.ilike.%${term}%`,
      );
    }
  }

  const { data, error } = await query;
  if (error) {
    console.error("Error fetching publications:", error);
    return { data: null, error: error.message };
  }
  return { data: (data ?? []).map(mapRowToPublication), error: null };
}

export async function getPublicationBySlug(slug: string): Promise<{
  data: Publication | null;
  error: string | null;
}> {
  const supabase = await createClient();

  const detail = async (select: string) =>
    supabase
      .from("publications")
      .select(select)
      .eq("slug", slug)
      .eq("is_published", true)
      .single();

  let { data, error } = await detail(PUBLICATION_PUBLIC_DETAIL_SELECT);

  // The enriched select names 0125's author-profile columns explicitly, so it
  // fails outright against a database where the migration has not landed —
  // which is exactly the window between a deploy and the migrate workflow.
  // Retry with the pre-0125 shape rather than 404ing every article: the byline
  // then falls back to name-derived author links, which is what it did before.
  if (error && /column|does not exist|schema cache/i.test(error.message ?? "")) {
    console.warn("[publications] enriched detail select failed, retrying legacy:", error.message);
    ({ data, error } = await detail(PUBLICATION_PUBLIC_DETAIL_SELECT_LEGACY));
  }

  if (error || !data) {
    return { data: null, error: error?.message ?? "Not found" };
  }
  const pub = mapRowToPublication(data);
  // Never expose a personal author email on the PUBLIC detail page — it would
  // otherwise be serialized into client-component props even when not displayed.
  // The same goes for the profile of an author the library has hidden. Admin
  // fetches (getPublicationForAdmin) keep both for editing.
  if (pub.authorships) {
    pub.authorships = pub.authorships.map((a) => ({
      ...a,
      author: publicAuthor(a.author),
    }));
  }
  return { data: pub, error: null };
}

export async function incrementPublicationViewCount(id: string, entry?: unknown) {
  // The lifetime counter stays signed-in-only (spam-resistant public badge);
  // view_logs analytics record every human visitor — anonymous included,
  // bot-filtered and rate-limited inside logContentView.
  const authClient = await createClient();
  const { data: { user } } = await authClient.auth.getUser();

  let error: { message: string } | null = null;
  if (user) {
    const supabase = createServiceClient();
    ({ error } = await supabase.rpc("increment_publication_view_count", { row_id: id }));
  }

  await logContentView("publication", id, entryClassForLog(entry));
  if (error) {
    console.error("Failed to increment publication view count:", error);
  }
}

// ── Admin queries ──────────────────────────────────────────────────────────────

/** Admin edit-page fetch: sees drafts. Guarded, service client. */
export async function getPublicationForAdmin(id: string): Promise<{
  data: Publication | null;
  error: string | null;
}> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("publications", "read");
  } catch (error) {
    return { data: null, error: errorMessage(error) };
  }

  const detail = async (select: string) =>
    admin.supabase.from("publications").select(select).eq("id", id).single();

  let { data, error } = await detail(PUBLICATION_DETAIL_SELECT);
  if (error && /column|does not exist|schema cache/i.test(error.message ?? "")) {
    ({ data, error } = await detail(PUBLICATION_DETAIL_SELECT_LEGACY));
  }

  if (error || !data) {
    return { data: null, error: error?.message ?? "Not found" };
  }
  const pub = mapRowToPublication(data);
  // The editor writes pdf_url back on save, so it needs the real address —
  // read from the service-only locations table (0181). A failed read THROWS:
  // an empty value here would let one save erase the article's PDF.
  pub.pdf_url = await getPublicationPdfUrl(pub.id, admin.supabase);
  return { data: pub, error: null };
}

// ── Figures (visual content, migration 0125) ─────────────────────────────────

/**
 * May the caller see this article's figures and tables?
 *
 * The public detail page only ever passes an already-published id; the admin
 * editor passes drafts. Probing an arbitrary draft id must not leak what it
 * holds, so a draft needs the publications read permission.
 */
async function mayReadMedia(supabase: ReturnType<typeof createServiceClient>, publicationId: string): Promise<boolean> {
  const { data: parent } = await supabase
    .from("publications")
    .select("is_published")
    .eq("id", publicationId)
    .maybeSingle();
  if (!parent) return false;
  if (parent.is_published) return true;
  try {
    await requirePermission("publications", "read");
    return true;
  } catch {
    return false;
  }
}

/**
 * A publication's figures, in display order.
 *
 * Its own query rather than an embed in PUBLICATION_DETAIL_SELECT: the figures
 * feed exactly one section of one page, and an embed that fails (before 0125
 * lands, say) would take the entire article record down with it. Returns [] on
 * any error, which renders as "this article has no figures" — the honest
 * degradation.
 */
export async function getPublicationFigures(publicationId: string): Promise<PublicationFigure[]> {
  const supabase = createServiceClient();
  if (!(await mayReadMedia(supabase, publicationId))) return [];

  const { data, error } = await supabase
    .from("publication_figures")
    .select("id, image_url, caption, caption_km, alt_text, credit, sort_order")
    .eq("publication_id", publicationId)
    .order("sort_order", { ascending: true });

  if (error) {
    console.warn("[publications] figures unavailable:", error.message);
    return [];
  }
  return (data ?? []).map(mapRowToFigure);
}

export interface PublicationFigureInput {
  image_url: string;
  caption?: string | null;
  caption_km?: string | null;
  alt_text?: string | null;
  credit?: string | null;
}

/**
 * Replace a publication's figure set.
 *
 * Replace-all, like authorships and supporting files: the rows are small link
 * records and the alternative (diffing ids across a client form) buys nothing
 * but the chance to get it wrong. Order is the array's order.
 *
 * Deliberately its OWN action rather than a limb of savePublicationWorkspace:
 * that save carries optimistic-concurrency, autosave-draft and publish-gate
 * machinery, and a figure caption edit has no business re-entering it.
 */
export async function savePublicationFigures(
  publicationId: string,
  figures: PublicationFigureInput[],
): Promise<{ success: boolean; error?: string }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("publications", "write");
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
  const { supabase, userId } = admin;

  const rows = figures
    .filter((f) => f.image_url?.trim())
    .slice(0, MAX_PUBLICATION_FIGURES)
    .map((f, i) => ({
      publication_id: publicationId,
      image_url: f.image_url.trim(),
      caption: f.caption?.trim() || null,
      caption_km: f.caption_km?.trim() || null,
      alt_text: f.alt_text?.trim() || null,
      credit: f.credit?.trim() || null,
      sort_order: i,
    }));

  // The new rows go in before the old ones come out, as for the tables below:
  // a failed insert must leave the last saved figures where they were.
  const { data: stored, error: readErr } = await supabase
    .from("publication_figures")
    .select("id")
    .eq("publication_id", publicationId);
  if (readErr) return { success: false, error: readErr.message };

  let added: string[] = [];
  if (rows.length > 0) {
    const { data, error } = await supabase.from("publication_figures").insert(rows).select("id");
    if (error) return { success: false, error: error.message };
    added = (data ?? []).map((r) => r.id as string);
  }
  if (stored && stored.length > 0) {
    const { error } = await supabase
      .from("publication_figures")
      .delete()
      .in("id", stored.map((r) => r.id as string));
    if (error) {
      // Leave one set, not two.
      if (added.length > 0) await supabase.from("publication_figures").delete().in("id", added);
      return { success: false, error: error.message };
    }
  }

  const { data: pub } = await supabase
    .from("publications")
    .select("slug")
    .eq("id", publicationId)
    .maybeSingle();

  await logAdminAction(userId, "publication.figures.save", "publications", publicationId, {
    count: rows.length,
  });
  revalidateAll((pub?.slug as string | undefined) ?? null);
  return { success: true };
}

// ── Tables (migration 0191) ──────────────────────────────────────────────────

/**
 * A publication's tables, in display order. Its own query for the reason the
 * figures have one, and [] on any error, so the page keeps working on a
 * database 0191 has not reached.
 */
export async function getPublicationTables(publicationId: string): Promise<PublicationTable[]> {
  const supabase = createServiceClient();
  if (!(await mayReadMedia(supabase, publicationId))) return [];

  const { data, error } = await supabase
    .from("publication_tables")
    .select("id, caption, caption_km, notes, credit, header, rows, sort_order")
    .eq("publication_id", publicationId)
    .order("sort_order", { ascending: true });

  if (error) {
    console.warn("[publications] tables unavailable:", error.message);
    return [];
  }
  return (data ?? []).map(mapRowToTable).filter((t) => t !== null);
}

/**
 * Replace a publication's tables; the array's order is the order readers see.
 *
 * Checked in full before anything is written, and one bad table refuses the
 * whole save. The new rows go in BEFORE the old ones come out: a cataloguer
 * types these cells by hand, so a failed insert must leave the last saved
 * tables where they were.
 */
export async function savePublicationTables(
  publicationId: string,
  tables: PublicationTableInput[],
): Promise<{ success: true } | { success: false; error: string } | { success: false; problem: TableProblem; index: number }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("publications", "write");
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
  const { supabase, userId } = admin;

  const check = checkTables(tables);
  if (!check.ok) return { success: false, problem: check.problem, index: check.index };

  const { data: pub, error: pubErr } = await supabase
    .from("publications")
    .select("slug")
    .eq("id", publicationId)
    .maybeSingle();
  if (pubErr || !pub) return { success: false, error: pubErr?.message ?? "Article not found" };

  const { data: old, error: oldErr } = await supabase
    .from("publication_tables")
    .select("id")
    .eq("publication_id", publicationId);
  if (oldErr) return { success: false, error: oldErr.message };

  let added: string[] = [];
  if (check.tables.length > 0) {
    const { data, error } = await supabase
      .from("publication_tables")
      .insert(check.tables.map((t, i) => ({ ...t, publication_id: publicationId, sort_order: i })))
      .select("id");
    if (error) return { success: false, error: error.message };
    added = (data ?? []).map((r) => r.id as string);
  }

  if (old && old.length > 0) {
    const { error } = await supabase
      .from("publication_tables")
      .delete()
      .in("id", old.map((r) => r.id as string));
    if (error) {
      // Leave one set, not two.
      if (added.length > 0) await supabase.from("publication_tables").delete().in("id", added);
      return { success: false, error: error.message };
    }
  }

  await logAdminAction(userId, "publication.tables.save", "publications", publicationId, {
    count: check.tables.length,
  });
  revalidateAll(pub.slug as string);
  return { success: true };
}

/**
 * An article's figures and tables for the editor, each null when it could not
 * be read in full. The public readers above answer [] for a failed read; an
 * editor that believed that would save "none" over what is stored.
 */
export async function loadPublicationMedia(
  publicationId: string,
): Promise<{ figures: PublicationFigure[] | null; tables: PublicationTable[] | null }> {
  let supabase: Awaited<ReturnType<typeof requirePermission>>["supabase"];
  try {
    ({ supabase } = await requirePermission("publications", "write"));
  } catch {
    return { figures: null, tables: null };
  }
  const [figures, tables] = await Promise.all([
    supabase
      .from("publication_figures")
      .select("id, image_url, caption, caption_km, alt_text, credit, sort_order")
      .eq("publication_id", publicationId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("publication_tables")
      .select("id, caption, caption_km, notes, credit, header, rows, sort_order")
      .eq("publication_id", publicationId)
      .order("sort_order", { ascending: true }),
  ]);
  const mapped = tables.error ? [] : (tables.data ?? []).map(mapRowToTable);
  return {
    figures: figures.error ? null : (figures.data ?? []).map(mapRowToFigure),
    tables: tables.error || mapped.includes(null) ? null : mapped.filter((t) => t !== null),
  };
}

// ── Publication mutations ──────────────────────────────────────────────────────

export async function createPublication(
  formData: PublicationData,
  authorships: AuthorshipInput[] = [],
  files: PublicationFileInput[] = [],
) {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("publications", "write");
  } catch (error) {
    return { success: false as const, error: errorMessage(error) };
  }
  const { supabase, userId } = admin;

  if (!formData.title?.trim()) return { success: false as const, error: "Title is required" };
  if (!formData.slug?.trim()) return { success: false as const, error: "Slug is required" };

  const sanitized = sanitizePublicationData(formData);
  if (sanitized.error || !sanitized.data) {
    return { success: false as const, error: sanitized.error ?? "Invalid publication data" };
  }

  const { data: created, error } = await supabase
    .from("publications")
    .insert([{
      ...sanitized.data,
      keywords: (formData.keywords ?? []).slice(0, 20),
      subjects: (formData.subjects ?? []).slice(0, 12),
      table_of_contents: (formData.table_of_contents ?? []).slice(0, 100),
      learning_outcomes: (formData.learning_outcomes ?? []).slice(0, 20),
      faqs: (formData.faqs ?? []).slice(0, 20),
      references: sanitized.data.references ?? [],
      created_by: userId,
    }])
    .select("id, title, slug")
    .single();

  if (error || !created) {
    if (error?.code === "23505") {
      return { success: false as const, error: "A publication with this slug already exists." };
    }
    return { success: false as const, error: error?.message ?? "Insert failed" };
  }

  if (authorships.length > 0) {
    const { error: authErr } = await supabase.from("publication_authorships").insert(
      authorships.map((a) => ({ ...pickAuthorship(a), publication_id: created.id })),
    );
    if (authErr) {
      return { success: false as const, error: `Saved article but failed to link authors: ${authErr.message}` };
    }
  }

  if (files.length > 0) {
    const { error: fileErr } = await supabase.from("publication_files").insert(
      files.map((f, i) => ({ ...pickFile(f, i), publication_id: created.id })),
    );
    if (fileErr) {
      return { success: false as const, error: `Saved article but failed to attach files: ${fileErr.message}` };
    }
  }

  // The hosted PDF lives in publication_locations (option B, step 3), never
  // in publications.pdf_url.
  if ("pdf_url" in formData) {
    try {
      await setPublicationPdfUrl(created.id, formData.pdf_url ?? null, supabase);
    } catch (pdfErr) {
      return { success: false as const, error: `Saved article but failed to attach its PDF: ${errorMessage(pdfErr)}` };
    }
  }

  await queuePublicationEmbedding(created.id);
  if (formData.pdf_url) {
    const pdfUrl = formData.pdf_url;
    after(() => indexPdfPagesSafe("publication", created.id, pdfUrl));
  }
  await logAdminAction(userId, "publication.create", "publications", created.id, { title: created.title });
  await createAdminNotification("new_publication", `New publication: "${created.title}"`, undefined, "/admin/publications");
  revalidateAll(created.slug as string);
  return { success: true as const, id: created.id as string };
}

export async function updatePublication(
  id: string,
  formData: PublicationData,
  authorships?: AuthorshipInput[],
  files?: PublicationFileInput[],
) {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("publications", "write");
  } catch (error) {
    return { success: false as const, error: errorMessage(error) };
  }
  const { supabase, userId } = admin;

  const sanitized = sanitizePublicationData(formData);
  if (sanitized.error || !sanitized.data) {
    return { success: false as const, error: sanitized.error ?? "Invalid publication data" };
  }

  // The stored address, from the service-only locations table (0181).
  const before = { pdf_url: await getPublicationPdfUrl(id, supabase).catch(() => null) };

  const { error } = await supabase
    .from("publications")
    .update({
      ...sanitized.data,
      keywords: (formData.keywords ?? []).slice(0, 20),
      subjects: (formData.subjects ?? []).slice(0, 12),
      table_of_contents: (formData.table_of_contents ?? []).slice(0, 100),
      learning_outcomes: (formData.learning_outcomes ?? []).slice(0, 20),
      faqs: (formData.faqs ?? []).slice(0, 20),
      references: sanitized.data.references ?? [],
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return { success: false as const, error: "A publication with this slug already exists." };
    }
    return { success: false as const, error: error.message };
  }

  // Replace-all semantics keep the form simple (rows are tiny link records).
  if (authorships) {
    await supabase.from("publication_authorships").delete().eq("publication_id", id);
    if (authorships.length > 0) {
      const { error: authErr } = await supabase.from("publication_authorships").insert(
        authorships.map((a) => ({ ...pickAuthorship(a), publication_id: id })),
      );
      if (authErr) {
        return { success: false as const, error: `Updated article but failed to link authors: ${authErr.message}` };
      }
    }
  }

  if (files) {
    await supabase.from("publication_files").delete().eq("publication_id", id);
    if (files.length > 0) {
      const { error: fileErr } = await supabase.from("publication_files").insert(
        files.map((f, i) => ({ ...pickFile(f, i), publication_id: id })),
      );
      if (fileErr) {
        return { success: false as const, error: `Updated article but failed to attach files: ${fileErr.message}` };
      }
    }
  }

  if ("pdf_url" in formData) {
    try {
      await setPublicationPdfUrl(id, formData.pdf_url ?? null, supabase);
    } catch (pdfErr) {
      return { success: false as const, error: `Updated article but failed to save its PDF: ${errorMessage(pdfErr)}` };
    }
  }

  await queuePublicationEmbedding(id);
  if (formData.pdf_url && formData.pdf_url !== before?.pdf_url) {
    const pdfUrl = formData.pdf_url;
    after(() => indexPdfPagesSafe("publication", id, pdfUrl));
  }
  await logAdminAction(userId, "publication.update", "publications", id, { title: formData.title });
  revalidateAll(formData.slug);
  return { success: true as const };
}

export async function togglePublicationPublishStatus(id: string, isPublished: boolean) {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("publications", "write");
  } catch (error) {
    return { success: false as const, error: errorMessage(error) };
  }
  const { supabase, userId } = admin;

  const updatePayload: { is_published: boolean; published_at?: string } = { is_published: isPublished };

  let firstPublish = false;
  if (isPublished) {
    const { data } = await supabase.from("publications").select("published_at").eq("id", id).single();
    if (data && !data.published_at) {
      updatePayload.published_at = new Date().toISOString();
      firstPublish = true;
    }
  }

  const { error } = await supabase.from("publications").update(updatePayload).eq("id", id);
  if (error) {
    return { success: false as const, error: error.message };
  }

  await logAdminAction(
    userId,
    isPublished ? "publication.publish" : "publication.unpublish",
    "publications",
    id,
  );
  // Only the FIRST publish notifies subscribers — re-publishing after an
  // unpublish/fix cycle must not spam them (published_at is set once).
  if (firstPublish) {
    await notifyPublicationSubscribers(id);
  }
  revalidateAll();
  return { success: true as const };
}

export async function deletePublication(id: string) {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("publications", "write");
  } catch (error) {
    return { success: false as const, error: errorMessage(error) };
  }
  const { supabase, userId } = admin;

  // Fetch URLs before deleting so we can clean up storage afterwards
  const { data: row } = await supabase
    .from("publications")
    .select("title, cover_url, publication_files(file_url)")
    .eq("id", id)
    .single();
  // The PDF address lives in the service-only locations table (0181), which
  // the delete below cascades away — so it is read first.
  const pdfUrl = await getPublicationPdfUrl(id, supabase).catch(() => null);

  await supabase.from("view_logs").delete().eq("content_type", "publication").eq("content_id", id);
  await supabase.from("book_pages").delete().eq("record_type", "publication").eq("record_id", id);
  await supabase.from("book_chunks").delete().eq("record_type", "publication").eq("record_id", id);
  await supabase.from("resource_index_state").delete().eq("record_type", "publication").eq("record_id", id);
  await supabase.from("resource_semantic_insights").delete().eq("record_type", "publication").eq("record_id", id);
  // Readers' saved items (0136) — see the note in deleteThesis.
  await supabase.from("reading_list_items").delete().eq("record_type", "publication").eq("record_id", id);
  // Readers' bookmarks (0141) — see the note in deleteBook.
  await supabase.from("reader_bookmarks").delete().eq("record_type", "publication").eq("record_id", id);

  const { error } = await supabase.from("publications").delete().eq("id", id);
  if (error) {
    return { success: false as const, error: error.message };
  }

  // Best-effort Zima cleanup (non-fatal — DB row is already gone)
  const extraFiles = Array.isArray(row?.publication_files) ? row.publication_files : [];
  const urls = [pdfUrl, row?.cover_url, ...extraFiles.map((f: { file_url: string }) => f.file_url)];
  for (const url of urls) {
    if (url) await zimaDelete(url as string).catch(() => null);
  }

  await logAdminAction(userId, "publication.delete", "publications", id, { title: row?.title });
  revalidateAll();
  return { success: true as const };
}

// ── Author / affiliation management ───────────────────────────────────────────

export async function searchPublicationAuthors(q: string): Promise<{
  data: PublicationAuthor[] | null;
  error: string | null;
}> {
  const supabase = await createClient();

  const run = (select: string) => {
    let query = supabase
      .from("publication_authors")
      .select(select)
      .order("full_name", { ascending: true })
      .limit(20);
    const term = sanitizeSearchTerm(q ?? "");
    if (term) {
      query = query.or(`full_name.ilike.%${term}%,full_name_km.ilike.%${term}%`);
    }
    return query;
  };

  let { data, error } = await run(AUTHOR_SELECT_FULL);
  if (isMissingColumnError(error)) ({ data, error } = await run(AUTHOR_SELECT_LEGACY));

  if (error) return { data: null, error: error.message };
  return { data: (data ?? []) as unknown as PublicationAuthor[], error: null };
}

export async function upsertPublicationAuthor(author: {
  id?: string;
  full_name: string;
  full_name_km?: string | null;
  orcid?: string | null;
  email?: string | null;
  bio?: string | null;
  bio_km?: string | null;
  photo_url?: string | null;
  /** Academic profile (migration 0125). Omitted keys are left untouched. */
  slug?: string | null;
  position_title?: string | null;
  affiliation_name?: string | null;
  website_url?: string | null;
  google_scholar_url?: string | null;
  research_gate_url?: string | null;
  research_interests?: string[];
  is_published?: boolean;
  /** PTEC staff (0162). Written separately so an older database still saves
   *  everything else. */
  is_ptec_staff?: boolean;
}): Promise<{ data: PublicationAuthor | null; error: string | null }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("publications", "write");
  } catch (error) {
    return { data: null, error: errorMessage(error) };
  }
  const { supabase, userId } = admin;

  const full_name = author.full_name?.trim();
  if (!full_name) return { data: null, error: "Author name is required" };

  // Validate before writing. An invalid ORCID or a "see my website" typed into
  // a URL field must be refused at the boundary, not published to a profile
  // page that then has to defend itself — lib/authors/links.ts drops bad
  // values at render, and a value that is silently dropped looks to the
  // librarian like the field did not save.
  if (author.orcid?.trim() && !isValidOrcid(author.orcid)) {
    return { data: null, error: "ORCID must look like 0000-0002-1825-0097." };
  }
  for (const [label, value] of [
    ["Website", author.website_url],
    ["Google Scholar", author.google_scholar_url],
    ["ResearchGate", author.research_gate_url],
  ] as const) {
    if (value?.trim() && !safeExternalUrl(value)) {
      return { data: null, error: `${label} must be a full http(s) address.` };
    }
  }

  const slug = author.slug?.trim() ? slugifyValue(author.slug) : slugifyValue(full_name);
  if (!slug) {
    return { data: null, error: "This name produces no usable profile address. Set a slug by hand." };
  }

  const legacyPayload = {
    full_name,
    full_name_km: author.full_name_km?.trim() || null,
    orcid: normalizeOrcid(author.orcid) ?? null,
    email: author.email?.trim() || null,
    bio: author.bio?.trim() || null,
    bio_km: author.bio_km?.trim() || null,
    photo_url: author.photo_url?.trim() || null,
  };

  const fullPayload = {
    ...legacyPayload,
    slug,
    position_title: author.position_title?.trim() || null,
    affiliation_name: author.affiliation_name?.trim() || null,
    website_url: safeExternalUrl(author.website_url),
    google_scholar_url: safeExternalUrl(author.google_scholar_url),
    research_gate_url: safeExternalUrl(author.research_gate_url),
    research_interests: (author.research_interests ?? [])
      .map((i) => i.trim())
      .filter(Boolean)
      .slice(0, 12),
    is_published: author.is_published ?? true,
  };

  const write = (payload: Record<string, unknown>, select: string) =>
    (author.id
      ? supabase.from("publication_authors").update(payload).eq("id", author.id)
      : supabase.from("publication_authors").insert(payload)
    )
      .select(select)
      .single();

  let { data, error } = await write(fullPayload, AUTHOR_SELECT_FULL);

  // Pre-0125 database: fall back to the columns it does have, so author
  // management keeps working during the deploy/migrate window.
  if (isMissingColumnError(error)) {
    ({ data, error } = await write(legacyPayload, AUTHOR_SELECT_LEGACY));
  }

  if (error) {
    // The partial unique index on slug. Two authors genuinely can share a
    // name, so this is a prompt to disambiguate, not a bug.
    if (error.code === "23505") {
      return {
        data: null,
        error: `The profile address "${slug}" is already taken by another author. Give this one a different slug.`,
      };
    }
    return { data: null, error: error.message };
  }

  // The staff flag (0162) is its own update: folding it into the payload
  // above would add a third fallback tier, and on a database without the
  // column the profile would then save without its 0125 fields.
  let staffError: string | null = null;
  if (author.is_ptec_staff !== undefined) {
    const { data: flagged, error: flagError } = await supabase
      .from("publication_authors")
      .update({ is_ptec_staff: author.is_ptec_staff })
      .eq("id", (data as unknown as PublicationAuthor).id)
      .select("id");
    if (flagError && !isMissingColumnError(flagError)) staffError = flagError.message;
    else if (!flagError && (flagged ?? []).length !== 1) staffError = "the staff flag matched no row";
  }

  await logAdminAction(
    userId,
    author.id ? "publication_author.update" : "publication_author.create",
    "publication_authors",
    (data as unknown as PublicationAuthor).id,
    { full_name, ...(author.is_ptec_staff !== undefined ? { is_ptec_staff: author.is_ptec_staff } : {}) },
  );

  // /authors/[slug] is ISR'd for an hour, so without this a biography edit
  // stays invisible long enough for the librarian to assume it did not save.
  // The record's PREVIOUS slug is busted too: on a rename it still resolves
  // (the profile resolver falls back to name matching) and would keep serving
  // the pre-rename page.
  const savedSlug = (data as unknown as PublicationAuthor).slug ?? slug;
  revalidateAuthorProfile(savedSlug, author.slug?.trim() || null);
  // The byline on every article they are credited on renders their name and
  // links to this slug.
  revalidatePublication(null);

  if (staffError) {
    return { data: data as unknown as PublicationAuthor, error: `Profile saved, but "PTEC staff" was not: ${staffError}` };
  }
  return { data: data as unknown as PublicationAuthor, error: null };
}

export async function deletePublicationAuthor(id: string): Promise<{ success: boolean; error?: string }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("publications", "write");
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
  const { supabase, userId } = admin;

  // Refuse to delete an author who is credited on something.
  //
  // publication_authorships cascades on delete, so removing this row would
  // silently strip this person from the byline of every article they wrote —
  // and the librarian doing it would see only "author deleted". Merging is the
  // safe way to remove a duplicate (mergePublicationAuthors moves the credits
  // first); an author with no credits is genuinely spare and deletes freely.
  const { count } = await supabase
    .from("publication_authorships")
    .select("author_id", { count: "exact", head: true })
    .eq("author_id", id);

  if ((count ?? 0) > 0) {
    return {
      success: false,
      error:
        `This author is credited on ${count} publication${count === 1 ? "" : "s"}. ` +
        "Deleting them would remove their name from those bylines. Merge them into " +
        "another author record instead, or remove them from each publication first.",
    };
  }

  const { data: before } = await supabase
    .from("publication_authors")
    .select("slug")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabase.from("publication_authors").delete().eq("id", id);
  if (error) return { success: false, error: error.message };

  await logAdminAction(userId, "publication_author.delete", "publication_authors", id);
  // The profile page must stop being served, not linger for the ISR window.
  revalidateAuthorProfile((before as { slug?: string | null } | null)?.slug ?? null);
  return { success: true };
}

export async function getPublicationAffiliations(): Promise<{
  data: PublicationAffiliation[] | null;
  error: string | null;
}> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("publication_affiliations")
    .select("id, name, name_km, city, country")
    .order("name", { ascending: true });

  if (error) return { data: null, error: error.message };
  return { data: (data ?? []) as PublicationAffiliation[], error: null };
}

export async function upsertPublicationAffiliation(affiliation: {
  id?: string;
  name: string;
  name_km?: string | null;
  city?: string | null;
  country?: string | null;
}): Promise<{ data: PublicationAffiliation | null; error: string | null }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("publications", "write");
  } catch (error) {
    return { data: null, error: errorMessage(error) };
  }
  const { supabase, userId } = admin;

  const name = affiliation.name?.trim();
  if (!name) return { data: null, error: "Affiliation name is required" };

  const payload = {
    name,
    name_km: affiliation.name_km?.trim() || null,
    city: affiliation.city?.trim() || null,
    country: affiliation.country?.trim() || null,
  };

  const query = affiliation.id
    ? supabase.from("publication_affiliations").update(payload).eq("id", affiliation.id)
    : supabase.from("publication_affiliations").insert(payload);

  const { data, error } = await query.select("id, name, name_km, city, country").single();
  if (error) return { data: null, error: error.message };

  await logAdminAction(
    userId,
    affiliation.id ? "publication_affiliation.update" : "publication_affiliation.create",
    "publication_affiliations",
    (data as PublicationAffiliation).id,
    { name },
  );
  return { data: data as PublicationAffiliation, error: null };
}

export async function deletePublicationAffiliation(id: string): Promise<{ success: boolean; error?: string }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("publications", "write");
  } catch (error) {
    return { success: false, error: errorMessage(error) };
  }
  const { supabase, userId } = admin;

  const { error } = await supabase.from("publication_affiliations").delete().eq("id", id);
  if (error) return { success: false, error: error.message };

  await logAdminAction(userId, "publication_affiliation.delete", "publication_affiliations", id);
  return { success: true };
}
