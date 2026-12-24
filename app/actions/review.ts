"use server";

// Editorial review workflow (migrations 0061 → 0086): books and theses move
// through draft → needs_review → in_review → verified/changes_requested →
// published/scheduled/archived, with provenance (created_by/updated_by),
// reviewer assignment, review notes, and version history captured by DB
// trigger (content_versions).
//
// Pre-migration safety: until 0086 is applied, the workflow columns don't
// exist — every select/update falls back to the 0061/0075 column set (the
// same rich-select → legacy-select pattern used when 0062 shipped), so the
// queue keeps working with the old approve/reject semantics.
//
// Role separation lives in lib/content-status.ts (canActorTransition):
// librarians cannot verify their own records; admins can, but the action is
// audit-logged as a self-approval override.

import {
  revalidateLocalizedPath as revalidatePath,
  revalidateBook,
  revalidateThesis,
} from "@/lib/cache/revalidate";
import { AdminAuthError, requirePermission, resolveAdminPermissions } from "@/lib/auth/requireAdmin";
import { requireAction } from "@/lib/admin/route-guard";
import { canRead, canWrite } from "@/lib/admin/access-policy";
import { logAdminAction } from "@/app/actions/audit";
import {
  canActorTransition,
  canonicalize,
  type CanonicalStatus,
} from "@/lib/content-status";
import { evaluateQuality, type QualityReport } from "@/lib/metadata-quality";
import { apa } from "@/lib/citations";
import { SITE_URL } from "@/lib/seo/site";
import { checkBookPublishReady, checkThesisPublishReady } from "@/lib/publish-readiness";
import { composeChangeNote, hasChangeRationale, normalizeReasons } from "@/lib/review/change-reasons";
import { verifyEbook } from "@/app/actions/ebooks";
import { verifyThesis } from "@/app/actions/theses";

export type ReviewItemType = "book" | "research";

/** Kept for backward compatibility with older imports. */
export type ReviewStatus = "pending_review" | "rejected";

export type ReviewPerson = { id: string; name: string };

export type ReviewFacts = {
  /** As stored: "km", "Khmer", "km_en"… The page translates it. */
  language: string | null;
  year: string | null;
  category: string | null;
  department: string | null;
  isbn: string | null;
  pages: number | null;
  advisor: string | null;
  doi: string | null;
  fileSizeKb: number | null;
};

export type ReviewItem = {
  id: string;
  type: ReviewItemType;
  title: string;
  author: string;
  coverUrl: string | null;
  status: CanonicalStatus;
  createdAt: string;
  submittedAt: string | null;
  verifiedAt: string | null;
  /** WHO stamped it. Provenance is half the value of a verification. */
  verifiedBy: ReviewPerson | null;
  reviewNote: string | null;
  createdBy: ReviewPerson | null;
  assignedReviewer: ReviewPerson | null;
  license: string | null;
  /** The stored values behind the checklist, so the page can show what each tick stands for. */
  facts: ReviewFacts;
  quality: QualityReport;
  /** APA line built strictly from stored fields — what an export would emit */
  citationPreview: string;
  /** Admin edit page for the record */
  editUrl: string;
  /** Public page (side-by-side preview target); null when not derivable */
  previewUrl: string | null;
  /**
   * The authenticated PROXY route for the record's file — never the storage
   * URL, which `zimaFetch()` serves with no credentials and would therefore
   * be a permanent, policy-free download link the moment it reached a client
   * (lib/books/storage-url-exposure.test.ts guards the book half of this).
   * The reviewer opens the actual document from inside the card through it.
   */
  fileHref: string;
};

const QUEUE_STATUSES = [
  "imported",
  "needs_review",
  "pending_review",
  "in_review",
  "changes_requested",
  "rejected",
  "verified",
  "scheduled",
] as const;

const WORKFLOW_COLS =
  "created_by, updated_by, review_note, assigned_reviewer, submitted_at, verified_at, verified_by, license";

/* `language` and `source_attribution` are what lib/metadata-quality.ts reads for
   those two checks. Without them here, every thesis was "missing" its required
   language and could never be verified in place. */
const BOOK_BASE_COLS =
  "id, title, slug, cover_url, status, created_at, language, published_at, description, category_id, isbn, pages, tags, source_attribution, authors(name), categories(name), departments(name)";
const RESEARCH_BASE_COLS =
  "id, title, cover_url, status, created_at, language, author_names, advisor_name, abstract, academic_year, has_file, file_size_kb, keywords, doi, department_id, source_attribution, departments(name)";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

/** 42703 = unknown column in SELECT; PGRST204 = unknown column in write. */
function isMissingColumn(error: { code?: string } | null): boolean {
  return error?.code === "42703" || error?.code === "PGRST204";
}

async function fetchQueueRows(db: Db, table: string, baseCols: string): Promise<{ rows: Row[]; hasWorkflowCols: boolean }> {
  const rich = await db
    .from(table)
    .select(`${baseCols}, ${WORKFLOW_COLS}`)
    .in("status", QUEUE_STATUSES as unknown as string[])
    .order("created_at", { ascending: false });
  if (!rich.error) return { rows: rich.data ?? [], hasWorkflowCols: true };
  if (!isMissingColumn(rich.error)) throw new Error(rich.error.message);

  const basic = await db
    .from(table)
    .select(baseCols)
    .in("status", ["pending_review", "rejected"])
    .order("created_at", { ascending: false });
  if (basic.error) throw new Error(basic.error.message);
  return { rows: basic.data ?? [], hasWorkflowCols: false };
}

/**
 * Queue 2: records that are already public but were never checked.
 *
 * "Publish immediately" writes status = 'published' with verified_at = null,
 * which QUEUE_STATUSES deliberately does not contain — so those rows had no
 * queue at all, while their public pages carried the "not yet verified by
 * library staff" citation warning. This is that queue.
 *
 * Cap: was 200 when this queue was an unpaginated card list (the whole DOM was
 * rendered at once). The /admin/review page now has full server-side pagination
 * (10 / 25 / 50 per page), so the cap is raised to match ID_SCAN_LIMIT and
 * allow reviewers to work through the entire backlog. Pre-0062 stacks have no
 * verified_at column — those return empty rather than throw, matching this
 * file's other legacy fallbacks.
 */
const UNVERIFIED_LIVE_CAP = 10_000;

async function fetchUnverifiedLiveRows(db: Db, table: string, baseCols: string): Promise<Row[]> {
  const res = await db
    .from(table)
    .select(`${baseCols}, ${WORKFLOW_COLS}`)
    .eq("status", "published")
    .is("verified_at", null)
    .order("created_at", { ascending: false })
    .limit(UNVERIFIED_LIVE_CAP);
  if (!res.error) return res.data ?? [];
  if (isMissingColumn(res.error)) return [];
  throw new Error(res.error.message);
}

async function fetchPeople(db: Db, ids: string[]): Promise<Map<string, ReviewPerson>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data } = await db.from("profiles").select("id, full_name, email").in("id", unique);
  const map = new Map<string, ReviewPerson>();
  for (const p of data ?? []) {
    map.set(p.id, { id: p.id, name: p.full_name || p.email || "Unknown" });
  }
  return map;
}

function yearOf(row: Row, isBook: boolean): string | null {
  const source = isBook ? row.published_at : (row.published_at ?? row.academic_year);
  const match = typeof source === "string" ? source.match(/\b(1[89]|20)\d{2}\b/) : null;
  return match ? match[0] : null;
}

function toItem(type: ReviewItemType, row: Row, people: Map<string, ReviewPerson>): ReviewItem {
  const isBook = type === "book";
  const author = isBook ? (row.authors?.name ?? "Unknown") : (row.author_names ?? "Unknown");
  const previewUrl = isBook ? (row.slug ? `/books/${row.slug}` : null) : `/theses/${row.id}`;
  return {
    id: row.id,
    type,
    title: row.title,
    author,
    coverUrl: row.cover_url ?? null,
    status: canonicalize(row.status),
    createdAt: row.created_at,
    submittedAt: row.submitted_at ?? null,
    verifiedAt: row.verified_at ?? null,
    verifiedBy: row.verified_by ? (people.get(row.verified_by) ?? null) : null,
    reviewNote: row.review_note ?? null,
    createdBy: row.created_by ? (people.get(row.created_by) ?? null) : null,
    assignedReviewer: row.assigned_reviewer ? (people.get(row.assigned_reviewer) ?? null) : null,
    license: row.license ?? null,
    facts: {
      language: row.language ?? null,
      year: yearOf(row, isBook),
      category: row.categories?.name ?? null,
      department: row.departments?.name ?? null,
      isbn: row.isbn ?? null,
      pages: row.pages ?? null,
      advisor: row.advisor_name ?? null,
      doi: row.doi ?? null,
      fileSizeKb: row.file_size_kb ?? null,
    },
    quality: evaluateQuality(isBook ? "book" : "thesis", row),
    citationPreview: apa({
      kind: isBook ? "book" : "thesis",
      title: row.title ?? "",
      authors: author && author !== "Unknown" ? [author] : [],
      year: yearOf(row, isBook),
      noteType: isBook ? null : "Thesis",
      doi: row.doi ?? null,
      url: previewUrl ? `${SITE_URL}${previewUrl}` : SITE_URL,
    }),
    editUrl: isBook ? `/admin/edit/${row.id}` : `/admin/theses/edit/${row.id}`,
    previewUrl,
    fileHref: isBook ? `/api/books/${row.id}/file` : `/api/theses/${row.id}/file`,
  };
}

/**
 * The queue's read gate, returning the viewer's own permission map so the
 * per-type filtering below reads the same numbers the gate enforced.
 */
async function requireQueueRead() {
  const { supabase } = await requirePermission("books", "read");
  const { role, isSuperAdmin, perms } = await resolveAdminPermissions();
  return { supabase, role, isSuperAdmin, perms };
}

export type ReviewQueues = {
  /** Submitted for approval, not yet public. */
  pending: ReviewItem[];
  /** Already public, metadata never verified (published straight from upload). */
  unverifiedLive: ReviewItem[];
  /** True when the unverified-live scan hit UNVERIFIED_LIVE_CAP. */
  unverifiedLiveCapped: boolean;
};

/**
 * Both review queues in one pass — they share the profiles lookup.
 *
 * READ-level, and per-type. Reading the queue is `books: read` (it is the books
 * workspace's queue and carries the books badge), but the theses half of it is
 * `research` data, so a viewer without `research: read` gets the book rows and
 * not the thesis rows — object-level authorization, rather than one gate over
 * two collections. It used to be `requireLibrarian()`, which meant a `staff`
 * account granted `books: write` on /admin/roles was promised the queue by the
 * sidebar and then refused by the action.
 */
export async function getReviewQueues(): Promise<ReviewQueues> {
  const { supabase, role, perms, isSuperAdmin } = await requireQueueRead();
  const includeResearch = canRead({ role, isSuperAdmin, perms }, "research");
  const none = async () => ({ rows: [] as Row[], hasWorkflowCols: false });

  const [books, research, liveBooks, liveResearch] = await Promise.all([
    fetchQueueRows(supabase, "books", BOOK_BASE_COLS),
    includeResearch ? fetchQueueRows(supabase, "research_reports", RESEARCH_BASE_COLS) : none(),
    fetchUnverifiedLiveRows(supabase, "books", BOOK_BASE_COLS),
    includeResearch
      ? fetchUnverifiedLiveRows(supabase, "research_reports", RESEARCH_BASE_COLS)
      : ([] as Row[]),
  ]);

  // One profiles lookup for all three roles a queue card names — creator,
  // assigned reviewer and verifier. Adding the verifier as a second query
  // would be an N+1 in disguise on the "already published" queue, where nearly
  // every row has one.
  const personIds = [...books.rows, ...research.rows, ...liveBooks, ...liveResearch].flatMap((r) =>
    [r.created_by, r.assigned_reviewer, r.verified_by].filter(Boolean),
  ) as string[];
  const people = await fetchPeople(supabase, personIds);

  const byNewest = (a: ReviewItem, b: ReviewItem) => b.createdAt.localeCompare(a.createdAt);

  return {
    pending: [
      ...books.rows.map((r) => toItem("book", r, people)),
      ...research.rows.map((r) => toItem("research", r, people)),
    ].sort(byNewest),
    unverifiedLive: [
      ...liveBooks.map((r) => toItem("book", r, people)),
      ...liveResearch.map((r) => toItem("research", r, people)),
    ].sort(byNewest),
    unverifiedLiveCapped:
      liveBooks.length >= UNVERIFIED_LIVE_CAP || liveResearch.length >= UNVERIFIED_LIVE_CAP,
  };
}

/** Pending queue only — kept for call sites that predate the second queue. */
export async function getReviewQueue(): Promise<ReviewItem[]> {
  return (await getReviewQueues()).pending;
}

/** Reviewer candidates for the assign dropdown. Assignment is a mutation, so
 *  the list of colleagues it discloses needs write on one of the two
 *  collections the queue covers — never plain read. */
export async function getReviewerOptions(): Promise<ReviewPerson[]> {
  const { supabase, role, isSuperAdmin, perms } = await resolveAdminPermissions();
  const viewer = { role, isSuperAdmin, perms };
  if (!canWrite(viewer, "books") && !canWrite(viewer, "research")) {
    throw new AdminAuthError("Forbidden", 403);
  }
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, email, role")
    .in("role", ["librarian", "admin", "super_admin"])
    .order("full_name", { ascending: true });
  return (data ?? []).map((p: Row) => ({ id: p.id, name: p.full_name || p.email || "Unknown" }));
}

/** Count shown as the sidebar badge; returns 0 on any failure. */
export async function getPendingReviewCount(): Promise<number> {
  try {
    const { supabase } = await requirePermission("books", "read");
    const actionable = ["needs_review", "pending_review", "in_review"];
    const [{ count: books }, { count: research }] = await Promise.all([
      supabase.from("books").select("id", { count: "exact", head: true }).in("status", actionable),
      supabase.from("research_reports").select("id", { count: "exact", head: true }).in("status", actionable),
    ]);
    return (books ?? 0) + (research ?? 0);
  } catch {
    return 0;
  }
}

function revalidateFor(type: ReviewItemType) {
  // Review transitions publish/unpublish content, so they change listings,
  // detail data, the homepage shelves AND the public counters — the central
  // helpers cover all of those (including the research_reports tag, which
  // this function used to miss: approving a thesis left the cached /theses
  // listing stale until its TTL lapsed).
  if (type === "book") {
    revalidateBook(undefined, { affectsHome: true });
  } else {
    revalidateThesis();
  }
  revalidatePath("/admin/review");
}

type ActionResult = { success: true } | { error: string };

/**
 * Core state-machine transition. `note` is required for changes_requested
 * (the recorded reason) and stored on the row for every transition that
 * carries one. `emergency` lets admins bypass the state machine for
 * authorized corrections — always audit-logged as an override.
 */
/** First hard blocker preventing this record from going live, or null.
 *  Reads the canonical server row; fails open when the lookup itself fails
 *  (the transition's own update will surface real errors). */
async function publishBlockerFor(
  supabase: Awaited<ReturnType<typeof requirePermission>>["supabase"],
  type: ReviewItemType,
  id: string,
): Promise<string | null> {
  if (type === "book") {
    const { data, error } = await supabase
      .from("books")
      .select("title, slug")
      .eq("id", id)
      .maybeSingle();
    if (error || !data) return null;
    const { count, error: fileError } = await supabase
      .from("book_files")
      .select("id", { count: "exact", head: true })
      .eq("book_id", id);
    if (fileError) return null;
    return checkBookPublishReady({ title: data.title, slug: data.slug, hasFile: (count ?? 0) > 0 });
  }
  const { data, error } = await supabase
    .from("research_reports")
    .select(
      "title, slug, program, cohort, academic_year, author_names, advisor_name, has_file, cover_url, abstract, keywords, references, license, official_title_verified",
    )
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  return checkThesisPublishReady({ ...data, status: "published" });
}

export async function transitionContent(
  type: ReviewItemType,
  id: string,
  to: CanonicalStatus,
  opts?: { note?: string; reasons?: string[]; scheduledAt?: string; emergency?: boolean },
): Promise<ActionResult> {
  try {
    const resource = type === "book" ? "books" : "research";
    const { supabase, user, role } = await requirePermission(resource, "write");
    const table = type === "book" ? "books" : "research_reports";

    /* Structured reasons + free text compose into ONE stored note (see
       lib/review/change-reasons.ts). The ids travel separately into the audit
       row so the categories stay queryable; `review_note` keeps being the one
       column an editor reads. */
    const reasons = normalizeReasons(opts?.reasons);
    const rawNote = opts?.note ?? "";
    const note = composeChangeNote(reasons, rawNote) || null;

    if (to === "changes_requested" && !hasChangeRationale(opts?.reasons, rawNote)) {
      return { error: "A reason is required when requesting changes" };
    }

    // Current row: status + creator for the role-separation check.
    let current: Row | null = null;
    {
      const rich = await supabase.from(table).select("id, title, status, created_by").eq("id", id).maybeSingle();
      if (rich.error && isMissingColumn(rich.error)) {
        const basic = await supabase.from(table).select("id, title, status").eq("id", id).maybeSingle();
        if (basic.error) return { error: basic.error.message };
        current = basic.data;
      } else if (rich.error) {
        return { error: rich.error.message };
      } else {
        current = rich.data;
      }
    }
    if (!current) return { error: "Record not found" };

    const isOwnContent = Boolean(current.created_by && current.created_by === user.id);
    const emergency = Boolean(opts?.emergency) && (role === "admin" || role === "super_admin");

    let override: string | null = emergency ? "emergency" : null;
    if (!emergency) {
      const check = canActorTransition({ role, from: current.status, to, isOwnContent });
      if (!check.allowed) return { error: check.reason ?? "Transition not allowed" };
      if (check.override) override = check.override;
    }

    // Publish-readiness gate: the review queue must not be a side door around
    // the per-entity publish checks (lib/publish-readiness.ts). Re-reads the
    // canonical server row; fails OPEN on lookup errors (e.g. a pre-0086
    // stack missing a column) — matching this file's legacy fallbacks.
    if (to === "published" || to === "scheduled") {
      const blocker = await publishBlockerFor(supabase, type, id);
      if (blocker) return { error: blocker };
    }

    const now = new Date().toISOString();
    const updates: Row = { status: to, updated_by: user.id };
    if (note !== null) updates.review_note = note;
    if (to === "needs_review") updates.submitted_at = now;
    if (to === "verified" || to === "published") {
      updates.verified_at = now;
      updates.verified_by = user.id;
    }
    if (to === "scheduled") {
      if (!opts?.scheduledAt) return { error: "A publish date is required to schedule" };
      updates.scheduled_at = opts.scheduledAt;
    }

    let { data: row, error } = await supabase.from(table).update(updates).eq("id", id).select("title").maybeSingle();
    if (error && isMissingColumn(error)) {
      // Pre-0086 fallback: only the 0061/0062 columns exist.
      const legacy: Row = { status: to === "changes_requested" ? "rejected" : to };
      if (to === "published") {
        legacy.verified_at = now;
        legacy.verified_by = user.id;
      }
      ({ data: row, error } = await supabase.from(table).update(legacy).eq("id", id).select("title").maybeSingle());
    }
    if (error) return { error: error.message };
    if (!row) return { error: "Record not found" };

    await logAdminAction(user.id, `content.${to}`, table, id, {
      title: row.title,
      from: canonicalize(current.status),
      ...(note ? { note } : {}),
      ...(reasons.length > 0 ? { reasons } : {}),
      ...(override ? { override } : {}),
    });

    revalidateFor(type);
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Update failed" };
  }
}

/** Assign (or clear) a reviewer. Requires 0086; fails gracefully before it. */
export async function assignReviewer(
  type: ReviewItemType,
  id: string,
  reviewerId: string | null,
): Promise<ActionResult> {
  try {
    const { supabase, user } = await requireAction(
      type === "book" ? "books.review.assign" : "research.review.assign",
    );
    const table = type === "book" ? "books" : "research_reports";
    const { error } = await supabase
      .from(table)
      .update({ assigned_reviewer: reviewerId, updated_by: user.id })
      .eq("id", id);
    if (error) {
      if (isMissingColumn(error)) return { error: "Reviewer assignment needs migration 0086 applied" };
      return { error: error.message };
    }
    await logAdminAction(user.id, "content.assign_reviewer", table, id, { reviewerId });
    revalidatePath("/admin/review");
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Update failed" };
  }
}

// ── Backward-compatible wrappers (pre-0086 call sites & simple buttons) ──

export async function approveContent(type: ReviewItemType, id: string) {
  return transitionContent(type, id, "published");
}

export async function rejectContent(type: ReviewItemType, id: string, note?: string) {
  return transitionContent(type, id, "changes_requested", {
    note: note ?? "Rejected without a stated reason (legacy action)",
  });
}

/**
 * Claim a record for yourself — the "Take over" button behind the
 * "somebody else is reviewing this" banner.
 *
 * Deliberately not a new mutation: it is `assignReviewer(…, me)`, so it runs
 * the same `books.review.assign` / `research.review.assign` policy and writes
 * the same `content.assign_reviewer` audit row. A takeover that bypassed the
 * assignment gate would be a second, weaker path to the same write.
 */
export async function claimReviewItem(type: ReviewItemType, id: string): Promise<ActionResult> {
  try {
    const { user } = await requireAction(
      type === "book" ? "books.review.assign" : "research.review.assign",
    );
    return await assignReviewer(type, id, user.id);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Update failed" };
  }
}

/**
 * Queue 2's one-click action: stamp the metadata as checked without touching
 * the record's status.
 *
 * transitionContent() cannot express this — canTransition() returns false for
 * from === to, and 'published' is exactly where these rows already sit. The
 * per-type actions already carry the full contract (reviewer-gated,
 * quality-gated, audit-logged, reversible), so this only delegates and then
 * refreshes the queue itself.
 */
export async function verifyReviewItem(type: ReviewItemType, id: string): Promise<ActionResult> {
  const res = type === "book" ? await verifyEbook(id) : await verifyThesis(id);
  if (!res.success) return { error: res.error ?? "Verification failed" };
  revalidatePath("/admin/review");
  return { success: true };
}
