"use server";

// app/admin/books/actions.ts
import { isMissingColumn } from "@/lib/db/missing-column";
import { revalidateLocalizedPath as revalidatePath, revalidateBook, revalidateTaxonomy } from "@/lib/cache/revalidate";
import { toBookFileAccess, type BookFileAccess } from "@/lib/books/access";
import { isBookAudience, readBookAudience, type BookAudience } from "@/lib/books/audience";
import { BOOK_ACCESS_TAG } from "@/lib/books/access-tag";
import { placeBookFiles } from "@/lib/books/protected-file";
import { institutionalAccessEnabled } from "@/lib/institutional/flag";
import { updateTag } from "next/cache";
import { after } from "next/server";
import { requirePermission } from "@/lib/auth/requireAdmin";
import { slugify } from "@/lib/books";
import { zimaDelete } from "@/lib/zima";
import { logAdminAction } from "@/app/actions/audit";
import { createAdminNotification } from "@/lib/admin-notifications";
import { indexPdfPagesSafe } from "@/lib/pdf-page-index";
import { recordResourceContributors } from "@/lib/resources/contributor-write";
import { normalizeBookLanguage } from "@/lib/books/language";
import { getOrgIdentity } from "@/lib/system-settings/config";
import { notifyNewBookPublished } from "@/lib/push-events";
import { EBOOKS_BASE_PATH } from "@/lib/admin/ebooks-url";
import { findBookDuplicates } from "@/lib/books/duplicate-detection/service";
import { normalizeTaxonomyValue } from "@/lib/books/duplicate-detection/normalize";
import { getSession, transition } from "@/lib/uploads/session";
import { ensureAuthorSlug } from "@/lib/authors/slug";
import { uploadLog } from "@/lib/uploads/log";
import { capSlug } from "@/lib/slug";

/** Parse comma-separated tag string from FormData into a clean string[] */
function parseTags(fd: FormData, field: "tags" | "keywords"): string[] {
  return (fd.get(field) as string ?? "")
    .split(",")
    .map(t => t.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function requiredText(formData: FormData, key: string) {
  const value = formData.get(key);
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${key} is required`);
  }
  return value.trim();
}

// Publication years must be plausible: no earlier than 1900 and at most one
// year in the future (forthcoming titles). A BLANK year is unknown and stays
// unknown (null). It used to default to the current year, which is how books
// imported with no year were published to Google Scholar and in JSON-LD as
// "2026-01-01" (docs/seo/AUDIT-VERIFICATION.md F3/N3, decision D11) — and a
// fabricated year also made unrelated records look like same-year duplicates.
function validatedYear(raw: unknown): number | null {
  const current = new Date().getFullYear();
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const year = Number(raw);
  if (Number.isNaN(year)) return null;
  if (!Number.isInteger(year) || year < 1900 || year > current + 1) {
    throw new Error(`Publication year must be between 1900 and ${current + 1}`);
  }
  return year;
}

/** Books store a year as `YYYY-01-01` (lib/seo/dates.ts publishes it as the
 *  year alone); an unknown year is stored as null, never as today. */
function yearDate(year: number | null): string | null {
  return year === null ? null : `${year}-01-01`;
}

/** The write failed only because this database has not had 0196 applied. */
function isMissingYearConfirmed(error: { code?: string; message?: string } | null): boolean {
  return isMissingColumn(error) && /publication_year_confirmed/i.test(error?.message ?? "");
}

function pickCoverColor(title: string): string {
  const coverColors = [
    "bg-[#0f766e]", "bg-[#2563eb]", "bg-[#7c3aed]", "bg-[#16a34a]",
    "bg-[#db2777]", "bg-[#0891b2]", "bg-[#ca8a04]", "bg-[#ea580c]",
    "bg-[#dc2626]", "bg-[#4f46e5]",
  ];
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = title.charCodeAt(i) + ((hash << 5) - hash);
  }
  return coverColors[Math.abs(hash) % coverColors.length];
}


// ── saveBookRecord ────────────────────────────────────────────────
export interface BookInput {
  title: string;
  author: string;
  department: string;
  category: string;
  language: string;
  fileUrl: string;
  summary?: string;
  isbn?: string;
  publisher?: string;
  year?: string | number;
  pages?: string | number;
  fileSizeKb?: string | number;
  coverUrl?: string;
  tags?: string;
  categoryId?: string;
  departmentId?: string;
  contentHash?: string;
  /** Zima folder the files were written to (migration 0128). Recorded, never
   *  recomputed: the uid in it is random and the title slug is truncated. */
  storageFolder?: string;
  /** "published" (default) goes live immediately; "pending_review" waits in /admin/review */
  status?: "published" | "pending_review";
  /**
   * Library policy (migration 0131): may readers take the file away?
   *
   * Undefined means "not specified by this client", which takes the column
   * default (true) — an older form build, or the bulk importer, must never
   * restrict a book by omission.
   */
  allowDownload?: boolean;
  /**
   * The authoritative file policy (migration 0151). When present it decides,
   * and `allowDownload` is ignored — the database trigger derives the legacy
   * column from this one, so writing both would be writing the same fact
   * twice. Undefined takes the column default, `public`.
   */
  fileAccess?: BookFileAccess;
  /** Optional librarian wording shown in place of the download action. */
  downloadDisabledReason?: string | null;
  license?: string;
  /** Canonical author chosen in the picker. When present and real, the book
   *  attaches to that exact row instead of upserting one by name — which is
   *  how "John Smith" stops becoming three people. Never trusted blindly: an
   *  id that does not exist falls back to the name path. */
  authorId?: string;
  /**
   * A librarian's explicit decision to save despite a BLOCKING duplicate.
   *
   * Only an ISBN collision can be overridden, and only into the review queue —
   * see assertNotDuplicate(). A byte-identical PDF has no legitimate override:
   * there is no second record to make of the same file.
   */
  duplicateOverride?: { acknowledgedBookId: string; reason: string };
  /**
   * The chunked-upload session whose file this record is for.
   *
   * When present, the save becomes the second half of a two-phase commit:
   * storage has the bytes (session STORED) and this action moves the session to
   * COMPLETED once the row exists. That is what makes the save IDEMPOTENT — a
   * repeat of the same submit is answered with the book the first one created
   * instead of inserting a second — and what makes "file in storage, no row in
   * the database" a state something can find rather than a permanent invisible
   * orphan.
   *
   * Optional: the bulk importer's legacy small-file path and the thesis and
   * publication forms do not open a session, and keep exactly the behaviour
   * they had.
   */
  uploadId?: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Escape LIKE metacharacters so a taxonomy name is matched as literal text. */
function likeLiteral(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * Find an existing category/department by name, case- and padding-insensitively.
 *
 * `.eq("name", …)` is case-sensitive, so "education" typed into a form that
 * already had "Education" inserted a second row — and then the two split the
 * collection between them on every listing page. Matching folds the case;
 * nothing is renamed or merged, and a genuinely new value is still created
 * with the casing the librarian typed.
 */
async function findTaxonomyByName(
  supabase: Awaited<ReturnType<typeof requirePermission>>["supabase"],
  table: "categories" | "departments",
  name: string,
): Promise<{ id: string } | null> {
  const { data: exact } = await supabase.from(table).select("id").eq("name", name).maybeSingle();
  if (exact) return exact;

  const { data: folded } = await supabase
    .from(table)
    .select("id, name")
    .ilike("name", likeLiteral(name))
    .limit(5);
  const target = normalizeTaxonomyValue(name);
  const hit = (folded ?? []).find((row: { name: string }) => normalizeTaxonomyValue(row.name) === target);
  return hit ? { id: (hit as { id: string }).id } : null;
}

/**
 * The server's own duplicate refusal — the one that actually prevents a row.
 *
 * The upload form checks before it uploads so a librarian is not made to wait
 * for a 40 MB transfer before being told, but that check is advisory: the
 * client can be stale, raced, or simply not run. This is the same detector,
 * on the same rules, at the moment of insert.
 *
 * Two blocking signals, treated differently on purpose:
 *
 *   * content_hash — byte-identical PDF. Never overridable. The file is
 *     already in the library; a second record of it is not a decision anyone
 *     needs to make. (The partial unique index on book_files.content_hash is
 *     the backstop behind this for two requests that race.)
 *   * isbn — the same registered identifier. Overridable, because a librarian
 *     can be looking at a genuine cataloguing error in the EXISTING record.
 *     The override does not publish: it routes to /admin/review with the
 *     acknowledgement recorded, so a second person sees it.
 */
async function assertNotDuplicate(
  supabase: Awaited<ReturnType<typeof requirePermission>>["supabase"],
  userId: string,
  input: BookInput,
  resolved: { title: string; author: string; year: number | null },
): Promise<{ status: "published" | "pending_review"; overrodeBookId: string | null }> {
  const requestedStatus = input.status === "pending_review" ? "pending_review" : "published";

  let assessment;
  try {
    assessment = await findBookDuplicates(supabase, {
      title: resolved.title,
      author: resolved.author,
      isbn: input.isbn ?? null,
      publisher: input.publisher ?? null,
      year: resolved.year,
      contentHash: input.contentHash?.trim() || null,
    });
  } catch (error) {
    // A detector that cannot run must not become a detector that says "clean".
    // It also must not take the upload down: the content-hash unique index
    // still stands behind this, so the save proceeds and the failure is loud.
    console.error("[saveBookRecord] duplicate re-check failed:", error);
    return { status: requestedStatus, overrodeBookId: null };
  }

  const top = assessment.top;
  if (!top || !assessment.blocked) return { status: requestedStatus, overrodeBookId: null };

  const overrideId = input.duplicateOverride?.acknowledgedBookId?.trim() ?? "";
  const overrideMatches = UUID_PATTERN.test(overrideId) && overrideId === top.bookId;

  if (top.signals.includes("content_hash")) {
    await logAdminAction(userId, "book.duplicate_blocked", "books", top.bookId, {
      signal: "content_hash",
      confidence: top.confidence,
      score: top.score,
      attemptedTitle: resolved.title,
    });
    throw new Error(
      `This exact PDF is already in the library as "${top.title}". Open that record instead of adding a second copy.`,
    );
  }

  if (!overrideMatches) {
    await logAdminAction(userId, "book.duplicate_blocked", "books", top.bookId, {
      signal: top.signals[0] ?? "isbn",
      confidence: top.confidence,
      score: top.score,
      attemptedTitle: resolved.title,
    });
    throw new Error(
      `ISBN ${input.isbn?.trim()} is already registered to "${top.title}". Correct the ISBN, or confirm this is a different edition to send it for review.`,
    );
  }

  await logAdminAction(userId, "book.duplicate_override", "books", top.bookId, {
    signal: top.signals[0] ?? "isbn",
    confidence: top.confidence,
    score: top.score,
    reason: input.duplicateOverride?.reason ?? "unspecified",
    attemptedTitle: resolved.title,
  });
  // An acknowledged duplicate never goes straight to the public library.
  return { status: "pending_review", overrodeBookId: top.bookId };
}

/**
 * Claim the upload session for this save, or answer with what already happened.
 *
 * THE PROBLEM THIS SOLVES. Before this, the only record that a file had reached
 * storage lived in a React ref in the browser. So:
 *
 *   * a save whose RESPONSE was lost (a refresh, a dropped connection, a
 *     mobile network switching cells) looked identical to a save that failed,
 *     and the form's error path deleted the stored PDF — a file that a
 *     perfectly good `books` row was already pointing at;
 *   * a librarian who pressed the button twice ran two inserts. The content-hash
 *     unique index on `book_files` caught most of those, but only after the
 *     second `books` row had been written and had to be deleted again, and only
 *     when a hash was present at all.
 *
 * Returning `{ replay }` means "this exact upload already became that book" —
 * the caller answers with its slug and inserts nothing.
 */
type SessionClaim =
  | { kind: "none" }
  | { kind: "claimed"; storedUrl: string }
  | { kind: "replay"; bookId: string }
  | { kind: "error"; message: string };

async function claimUploadSession(
  input: BookInput,
  userId: string,
): Promise<SessionClaim> {
  const uploadId = input.uploadId?.trim();
  if (!uploadId) return { kind: "none" };

  const session = await getSession(uploadId);
  if (!session) {
    // The session expired or never existed. The file URL still has to be
    // saved — refusing here would strand bytes that ARE in storage — so this
    // degrades to the un-sessioned path rather than failing the librarian.
    return { kind: "none" };
  }
  if (session.ownerId !== userId) {
    return { kind: "error", message: "This upload belongs to a different account." };
  }

  if (session.state === "COMPLETED" && session.resourceId) {
    return { kind: "replay", bookId: session.resourceId };
  }
  if (session.state === "FAILED" || session.state === "CANCELLED") {
    return { kind: "error", message: "That upload was cancelled. Upload the file again." };
  }
  if (session.state !== "STORED" && session.state !== "ORPHANED") {
    return {
      kind: "error",
      message:
        session.state === "SAVING_DB"
          ? "This book is already being saved. Wait a moment before trying again."
          : "The file has not finished uploading yet.",
    };
  }

  // The row must point at the file this session actually stored. A mismatch
  // means the client sent a URL from somewhere else, which would produce a
  // book whose bytes nothing accounts for.
  if (session.storedUrl && input.fileUrl?.trim() && session.storedUrl !== input.fileUrl.trim()) {
    return { kind: "error", message: "The uploaded file does not match this upload session." };
  }

  const claimed = await transition(uploadId, ["STORED", "ORPHANED"], "SAVING_DB");
  if (!claimed) {
    // Lost the race. Re-read: the winner may already have finished.
    const now = await getSession(uploadId);
    if (now?.state === "COMPLETED" && now.resourceId) {
      return { kind: "replay", bookId: now.resourceId };
    }
    return { kind: "error", message: "This book is already being saved. Wait a moment before trying again." };
  }

  uploadLog({ event: "db_save_start", uploadId, userId, state: "SAVING_DB" });
  return { kind: "claimed", storedUrl: claimed.storedUrl ?? input.fileUrl };
}

/**
 * Hand the session back after a failed insert.
 *
 * Back to STORED, not to FAILED: the FILE is still good and still in storage,
 * so the operator can fix the metadata and press save again without
 * re-uploading a byte. FAILED here would make a perfectly usable 95 MB upload
 * unreachable because a category name was wrong.
 */
async function releaseUploadSession(uploadId: string | undefined, message: string): Promise<void> {
  const id = uploadId?.trim();
  if (!id) return;
  await transition(id, "SAVING_DB", "STORED", {
    errorCode: "DATABASE_SAVE_FAILED",
    errorMessage: message.slice(0, 500),
  }).catch(() => undefined);
  uploadLog({ event: "session_failed", uploadId: id, errorCode: "DATABASE_SAVE_FAILED", message: message.slice(0, 300) });
}

export async function saveBookRecord(input: BookInput): Promise<{ error: string } | { success: true; slug: string }> {
  try {
  const { supabase, user } = await requirePermission("books", "write");

  /* Two-phase commit, phase two. Claimed BEFORE the duplicate gate on purpose:
     a replayed save must be answered with the book it already created, and
     asking the duplicate detector first would instead refuse it as "this PDF is
     already in the library" — which is true, and is the wrong answer, because
     the book it collides with is the one this very call created. */
  const claim = await claimUploadSession(input, user.id);
  if (claim.kind === "error") return { error: claim.message };
  if (claim.kind === "replay") {
    const { data: existing } = await supabase
      .from("books")
      .select("slug")
      .eq("id", claim.bookId)
      .maybeSingle();
    if (existing?.slug) {
      uploadLog({
        event: "db_save_replayed",
        uploadId: input.uploadId,
        userId: user.id,
        state: "COMPLETED",
      });
      return { success: true, slug: existing.slug };
    }
    // The session says COMPLETED but the book is gone — deleted since. Fall
    // through and let this call create a fresh record for the same file.
  }

  const title      = input.title?.trim();
  const author     = input.author?.trim();
  const department = input.department?.trim();
  const category   = input.category?.trim();
  // Normalised on the way in, not just validated. The form offers two options,
  // but this action is also the common save path for the bulk importer — and an
  // import is exactly what wrote 35 books as "kh", which `languageCode()` then
  // could not read, stripping `inLanguage` from 11.8% of the catalogue.
  const language   = normalizeBookLanguage(input.language) ?? undefined;
  const summary    = input.summary?.trim() || "";
  const fileUrl    = input.fileUrl?.trim();

  if (!title)      throw new Error("title is required");
  if (!author)     throw new Error("author is required");
  if (!department) throw new Error("department is required");
  if (!category)   throw new Error("category is required");
  if (!language)   throw new Error("language is required");
  if (!fileUrl)    throw new Error("fileUrl is required");

  const isbn       = input.isbn?.trim() || null;
  const publisher  = input.publisher?.trim() || null;
  const year       = validatedYear(input.year);

  // THE authoritative duplicate refusal. Deliberately before the slug loop and
  // every insert: a blocked save must leave nothing behind.
  const { status: effectiveStatus, overrodeBookId } = await assertNotDuplicate(
    supabase,
    user.id,
    input,
    { title, author, year },
  );
  const pages      = Number(input.pages) || 1;
  const fileSizeKb = Number(input.fileSizeKb) || 0;
  const coverUrl   = input.coverUrl?.trim() || null;

  // A NEW book's slug is capped to its first words (SEO Phase 2.8, D8);
  // existing slugs are never recomputed.
  let slug       = capSlug(slugify(title));
  const coverColor = pickCoverColor(title);

  let slugIsUnique = false;
  let slugSuffix = 1;
  let checkSlug = slug;

  while (!slugIsUnique) {
    const { data: existingBook } = await supabase
      .from("books")
      .select("id")
      .eq("slug", checkSlug)
      .maybeSingle();

    if (existingBook) {
      checkSlug = `${slug}-${slugSuffix}`;
      slugSuffix++;
    } else {
      slugIsUnique = true;
      slug = checkSlug;
    }
  }

  // Canonical author reuse. A picked id is verified to exist before it is
  // trusted — a client-supplied uuid must never become a foreign key on the
  // word of the client — and anything else falls back to the upsert-by-name
  // path this form has always used.
  let authorId: string | null = null;
  const pickedAuthorId = input.authorId?.trim();
  if (pickedAuthorId && UUID_PATTERN.test(pickedAuthorId)) {
    const { data: picked } = await supabase
      .from("authors")
      .select("id")
      .eq("id", pickedAuthorId)
      .maybeSingle();
    if (picked) authorId = picked.id;
  }
  if (!authorId) {
    const { data: authorRow, error: authorError } = await supabase
      .from("authors")
      .upsert({ name: author }, { onConflict: "name" })
      .select("id")
      .single();
    if (authorError) throw new Error(`Author error: ${authorError.message}`);
    authorId = authorRow.id;
    // The upsert deliberately writes only the name (see ensureAuthorSlug):
    // without this the row keeps slug = NULL and middleware's gate 404s the
    // author's own page.
    await ensureAuthorSlug(supabase, authorRow.id, author);
  }

  // Look up existing category first; only insert if not found
  let categoryId: string;
  const providedCategoryId = input.categoryId?.trim();

  if (providedCategoryId) {
    categoryId = providedCategoryId;
  } else {
    const existingCat = await findTaxonomyByName(supabase, "categories", category);

    if (existingCat) {
      categoryId = existingCat.id;
    } else {
      const { data: newCat, error: catInsertErr } = await supabase
        .from("categories")
        .insert({ name: category, slug: slugify(category) })
        .select("id")
        .single();
      if (catInsertErr) {
        // Race condition — retry select
        const { data: retryCat } = await supabase
          .from("categories").select("id").eq("name", category).single();
        if (!retryCat) throw new Error(`Category error: ${catInsertErr.message}`);
        categoryId = retryCat.id;
      } else {
        categoryId = newCat.id;
      }
    }
  }

  // Look up existing department first; only insert if not found
  let departmentId: string;
  const providedDepartmentId = input.departmentId?.trim();

  if (providedDepartmentId) {
    departmentId = providedDepartmentId;
  } else {
    const existingDept = await findTaxonomyByName(supabase, "departments", department);

    if (existingDept) {
      departmentId = existingDept.id;
    } else {
      const { data: newDept, error: deptInsertErr } = await supabase
        .from("departments")
        .insert({ name: department, slug: slugify(department) })
        .select("id")
        .single();
      if (deptInsertErr) {
        const { data: retryDept } = await supabase
          .from("departments").select("id").eq("name", department).single();
        if (!retryDept) return { error: `Department error: ${deptInsertErr.message}` };
        departmentId = retryDept.id;
      } else {
        departmentId = newDept.id;
      }
    }
  }

  const tagsArr = (input.tags ?? "")
    .split(",")
    .map((t: string) => t.trim())
    .filter(Boolean)
    .slice(0, 20);

  // One reading of the client's intent. `fileAccess` wins; `allowDownload` is
  // the legacy spelling of the same decision and is mapped rather than
  // written, so a caller that predates 0151 keeps working unchanged.
  const resolvedFileAccess: BookFileAccess | null =
    input.fileAccess ??
    (input.allowDownload === false
      ? "read_online"
      : input.allowDownload === true
        ? "public"
        : null);

  const bookRow = {
      title,
      slug,
      description:  summary,
      author_id:    authorId,
      category_id:  categoryId,
      department_id: departmentId,
      language,
      published_at: yearDate(year),
      is_published: effectiveStatus !== "pending_review",
      // Only reference the status/license columns (migrations 0061/0062)
      // when actually set — keeps this insert working even pre-migration.
      ...(effectiveStatus === "pending_review" ? { status: "pending_review" } : {}),
      ...(input.license?.trim() ? { license: input.license.trim() } : {}),
      department,
      isbn,
      publisher,
      pages,
      cover_color:  coverColor,
      cover_url:    coverUrl,
      storage_folder: input.storageFolder?.trim() || null,
      // Only written when the client actually decided (0131, widened by
      // 0151). An absent key takes the column default — `public` — so the
      // bulk importer and any older form build keep producing downloadable
      // books, and the insert still works on a database neither migration
      // has reached.
      //
      // `file_access` is written, never `allow_download`: the trigger derives
      // the legacy column from this one, and writing both would be asserting
      // the same fact twice in a payload where they could disagree.
      ...(resolvedFileAccess === null
        ? {}
        : {
            file_access: resolvedFileAccess,
            download_disabled_reason:
              resolvedFileAccess === "public"
                ? null
                : input.downloadDisabledReason?.trim() || null,
          }),
      tags: tagsArr,
      // A year that reached here was entered: neither form fills one in by
      // itself, and a blank CSV cell arrives blank (0196).
      publication_year_confirmed: year !== null,
  };
  const insertBook = (row: Record<string, unknown>) =>
    supabase.from("books").insert(row).select("id, slug").single();

  let { data: book, error: bookError } = await insertBook(bookRow);
  // A database without 0196 still takes the book; only the confirmation is lost.
  if (isMissingYearConfirmed(bookError)) {
    const { publication_year_confirmed: _unsaved, ...rest } = bookRow;
    void _unsaved;
    ({ data: book, error: bookError } = await insertBook(rest));
  }
  if (bookError || !book) throw new Error(`Book error: ${bookError?.message ?? "no row returned"}`);

  const { error: fileError } = await supabase.from("book_files").insert({
    book_id:        book.id,
    format:         "pdf",
    file_url:       fileUrl,
    file_size_kb:   fileSizeKb,
    download_count: 0,
    content_hash:   input.contentHash?.trim() || null,
  });
  if (fileError) {
    // Don't leave a published book row with no file behind
    await supabase.from("books").delete().eq("id", book.id);
    // Unique-index backstop for a duplicate that raced past the upload check
    if (fileError.code === "23505" && fileError.message.includes("content_hash")) {
      throw new Error("This PDF was just uploaded as another book — duplicate file rejected.");
    }
    throw new Error(`File error: ${fileError.message}`);
  }

  await logAdminAction(user.id, "book.create", "books", book.id, {
    title,
    status: effectiveStatus,
    ...(resolvedFileAccess && resolvedFileAccess !== "public"
      ? { fileAccess: resolvedFileAccess }
      : {}),
    ...(overrodeBookId ? { duplicateOf: overrodeBookId } : {}),
  });
  if (effectiveStatus === "pending_review") {
    await createAdminNotification("new_book", `Book submitted for review: "${title}"`, undefined, "/admin/review");
  } else {
    await createAdminNotification("new_book", `New book added: "${title}"`, undefined, `/books/${book.slug}`);
    after(() => notifyNewBookPublished({ id: book.id, title, slug: book.slug }));
  }

  /* The row exists and owns the file. Recording that on the session is what
     closes the commit: from here a repeat of this save replays instead of
     inserting, and the reconciler will never mistake these bytes for an
     orphan. Best-effort — a book that exists must not be reported as a failure
     because a bookkeeping update did not land. */
  if (input.uploadId?.trim()) {
    await transition(input.uploadId.trim(), "SAVING_DB", "COMPLETED", {
      resourceType: "book",
      resourceId: book.id,
    }).catch(() => undefined);
    uploadLog({
      event: "db_save_done",
      uploadId: input.uploadId.trim(),
      userId: user.id,
      state: "COMPLETED",
    });
  }

  revalidateBook(book.slug, { affectsHome: true });

  // Full-text page indexing (book_pages, migration 0066). Runs after the
  // response is sent so the admin isn't kept waiting on PDF parsing; failures
  // only log — scripts/extract-pdf-text.ts remains the repair safety net.
  after(() => indexPdfPagesSafe("book", book.id, fileUrl));

  // Canonical contributor credits (contributors + resource_contributors, 0105).
  //
  // `books.author_id` is a SINGULAR foreign key, so the legacy write above can
  // record only ONE author for a book that may name five — which is why the
  // byline string was the only place the truth lived, and why every renderer
  // re-parsed it and 30% got it wrong (docs/SEO-3.0-AUDIT.md F-3). This records
  // the normalized truth in the model that can actually hold it: typed
  // person/organisation, ordered, with the role the byline stated.
  //
  // Additive on purpose. The legacy author row and author_id are untouched, so
  // no author URL moves. Non-fatal and deferred, like the indexing above: a
  // credit that cannot be written must never fail a book that is already saved.
  after(async () => {
    await recordResourceContributors(supabase, {
      resourceType: "book",
      resourceId: book.id,
      byline: author,
      org: await getOrgIdentity(),
    });
  });

  return { success: true, slug: book.slug };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    /* The bytes are still in storage and still good. Handing the session back
       to STORED means the librarian can correct whatever the database refused
       and save again without re-uploading the file — and means the file is
       accounted for either way, instead of becoming the invisible orphan this
       whole path used to produce. */
    await releaseUploadSession(input.uploadId, message);
    return { error: message };
  }
}

// ── deleteBook — also removes PDF + cover from Storage ───────────
export async function deleteBook(bookId: string) {
  const { supabase, user } = await requirePermission("books", "write");

  // ── 1. Fetch book_files + cover_url before deleting ──────────
  const { data: bookFiles } = await supabase
    .from("book_files")
    .select("id, file_url")
    .eq("book_id", bookId);

  const { data: bookData } = await supabase
    .from("books")
    .select("cover_url, slug")
    .eq("id", bookId)
    .single();

  // ── 2. Collect file URLs to delete from storage ──────────────
  const fileUrls: string[] = [];
  for (const f of bookFiles ?? []) {
    if (f.file_url) fileUrls.push(f.file_url);
  }
  if (bookData?.cover_url) fileUrls.push(bookData.cover_url);

  // ── 3. Delete DB records ──────────────────────────────────────
  // Clear dependent logs and relations first to avoid foreign key errors
  const bookFileIds = bookFiles?.map((f) => f.id) || [];
  if (bookFileIds.length > 0) {
    await supabase.from("download_logs").delete().in("book_file_id", bookFileIds);
  }

  await Promise.all([
    supabase.from("view_logs").delete().eq("content_type", "book").eq("content_id", bookId),
    supabase.from("reviews").delete().eq("book_id", bookId),
    supabase.from("saved_books").delete().eq("book_id", bookId),
    supabase.from("reading_progress").delete().eq("book_id", bookId),
    // Full-text page index, chunk embeddings, the index-state row and the
    // semantic insights derived from them
    // (no FK — polymorphic record_id, migrations 0066/0082/0133/0137)
    supabase.from("book_pages").delete().eq("record_type", "book").eq("record_id", bookId),
    supabase.from("book_chunks").delete().eq("record_type", "book").eq("record_id", bookId),
    supabase.from("resource_index_state").delete().eq("record_type", "book").eq("record_id", bookId),
    supabase.from("resource_semantic_insights").delete().eq("record_type", "book").eq("record_id", bookId),
    // Readers' saved items (0136). Also polymorphic with no FK, and its own
    // migration records the cleanup obligation that lands here. Without it a
    // deleted book stays in every reader's collection as a row that counts
    // toward the list's size and renders as nothing.
    supabase.from("reading_list_items").delete().eq("record_type", "book").eq("record_id", bookId),
    // Readers' bookmarks (0141). Polymorphic and FK-less for the same reason,
    // and carrying the same obligation: a bookmark to a deleted book is a row
    // in the panel that opens nothing.
    supabase.from("reader_bookmarks").delete().eq("record_type", "book").eq("record_id", bookId),
    // File-health rows (0065). Polymorphic and FK-less again. The out-of-band
    // sweep only ever revisits records that still exist, so a row left here is
    // never corrected: it counts toward the sidebar's "broken files" badge for
    // good, and /admin/data-quality renders it with a null title and an edit
    // link to a record that 404s — a defect a librarian cannot clear.
    supabase.from("file_health").delete().eq("record_type", "book").eq("record_id", bookId),
  ]);

  await supabase.from("book_files").delete().eq("book_id", bookId);
  const { error } = await supabase.from("books").delete().eq("id", bookId);
  if (error) throw new Error(`Delete failed: ${error.message}`);

  // ── 4. Delete files from Zima (non-fatal; no-ops for legacy R2 URLs) ──
  for (const url of fileUrls) {
    await zimaDelete(url).catch(() => null);
  }

  await logAdminAction(user.id, "book.delete", "books", bookId);

  // Include the deleted book's own detail page — leaving it cached would keep
  // serving a page for a record that no longer exists.
  revalidateBook(bookData?.slug, { affectsHome: true });
  revalidatePath("/admin");
  revalidatePath(EBOOKS_BASE_PATH);
}

// ── updateBook — handles cover URL update ────────────────────────
export async function updateBook(
  bookId: string,
  formData: FormData,
): Promise<{ error: string } | { success: true; slug: string }> {
  try {
    const { supabase, user, role } = await requirePermission("books", "write");

    const title      = requiredText(formData, "title");
    const author     = requiredText(formData, "author");
    const department = requiredText(formData, "department");
    const category   = requiredText(formData, "category");
    const language   = normalizeBookLanguage(requiredText(formData, "language")) ?? "";
    const summary    = formData.get("summary")?.toString().trim() || "";

    const isbn      = formData.get("isbn")?.toString().trim() || null;
    const publisher = formData.get("publisher")?.toString().trim() || null;
    const license   = formData.get("license")?.toString().trim() || null;
    const year  = validatedYear(formData.get("year"));
    const yearConfirmed = formData.has("yearConfirmed")
      ? year !== null && formData.get("yearConfirmed") === "1"
      : null;
    const pages = Number(formData.get("pages")) || 1;

    // File policy (0131, widened by 0151). The form posts `fileAccess` on
    // every submit; a payload without the key at all (an older build, or a
    // caller that only means to change metadata) leaves the librarian's
    // setting exactly as it found it rather than resetting it to "public".
    //
    // `allowDownload` is still accepted as the legacy spelling and mapped to
    // the new column — it cannot express `catalogue_only`, so it can only
    // ever select between the two states it always could.
    const fileAccessRaw = formData.get("fileAccess")?.toString().trim();
    const allowDownloadRaw = formData.get("allowDownload");
    const fileAccess: BookFileAccess | null = fileAccessRaw
      ? toBookFileAccess(fileAccessRaw)
      : allowDownloadRaw === null
        ? null
        : allowDownloadRaw.toString() === "1"
          ? "public"
          : "read_online";
    const downloadReason = formData.get("downloadDisabledReason")?.toString().trim() || null;

    // Audience (0187). Absent → unchanged (the form posts it only when the
    // librarian changed it). `public` is always accepted, so a restriction can
    // always be lifted; any other audience only while INSTITUTIONAL_ACCESS is
    // on — with the switch off a members-only book is closed to everyone, and
    // nobody should be able to close a book by accident through this form.
    const audienceRaw = formData.get("audienceScope")?.toString().trim();
    let audienceScope: BookAudience | null = null;
    if (audienceRaw) {
      if (!isBookAudience(audienceRaw)) throw new Error("Unknown audience.");
      if (audienceRaw !== "public" && !institutionalAccessEnabled()) {
        throw new Error("Members-only audiences are not available: institutional access is switched off.");
      }
      audienceScope = audienceRaw;
    }

    // SEO overrides (migration 0112): blank → null so the builder auto-generates.
    const seoTitle       = formData.get("seo_title")?.toString().trim() || null;
    const seoDescription = formData.get("seo_description")?.toString().trim() || null;
    const ogImage        = formData.get("og_image")?.toString().trim() || null;

    // coverUrl handling:
    //   "__remove__" → set cover_url to null
    //   "https://…"  → set new cover URL
    //   absent/""    → keep existing (don't update cover_url)
    const coverUrlRaw = formData.get("coverUrl")?.toString().trim();
    const coverUpdate: { cover_url?: string | null } = {};
    if (coverUrlRaw === "__remove__") {
      coverUpdate.cover_url = null;
    } else if (coverUrlRaw && coverUrlRaw.startsWith("http")) {
      coverUpdate.cover_url = coverUrlRaw;
    }
    // else: no change to cover_url

    // Same canonical-author rule as the upload form: a verified picked id wins,
    // otherwise upsert by name.
    let editAuthorId: string | null = null;
    const pickedEditAuthorId = formData.get("authorId")?.toString().trim();
    if (pickedEditAuthorId && UUID_PATTERN.test(pickedEditAuthorId)) {
      const { data: picked } = await supabase
        .from("authors")
        .select("id")
        .eq("id", pickedEditAuthorId)
        .maybeSingle();
      if (picked) editAuthorId = picked.id;
    }
    if (!editAuthorId) {
      const { data: authorRow, error: authorError } = await supabase
        .from("authors")
        .upsert({ name: author }, { onConflict: "name" })
        .select("id")
        .single();
      if (authorError) throw new Error(`Author error: ${authorError.message}`);
      editAuthorId = authorRow.id;
      await ensureAuthorSlug(supabase, authorRow.id, author);
    }

    // Look up existing category first; only insert if not found
    let categoryId: string;
    const providedCategoryId = formData.get("categoryId")?.toString().trim();

    if (providedCategoryId) {
      categoryId = providedCategoryId;
    } else {
      const existingCat = await findTaxonomyByName(supabase, "categories", category);

      if (existingCat) {
        categoryId = existingCat.id;
      } else {
        const { data: newCat, error: catInsertErr } = await supabase
          .from("categories")
          .insert({ name: category, slug: slugify(category) })
          .select("id")
          .single();
        if (catInsertErr) {
          // Two `.eq()` reads, never one `.or()` string.
          //
          // This was `.or(`name.eq."${NAME}",slug.eq."${SLUG}"`)`, and the
          // value was interpolated into a PostgREST filter EXPRESSION with
          // hand-written quotes. A name containing `"` or `,` closes the
          // quoted literal and appends filter terms of the caller's choosing —
          // a librarian-authored taxonomy name reaching a query language is
          // the same defect `sanitizeFilterTerm` exists to prevent everywhere
          // else in this app. `.eq()` sends the value as a parameter, so no
          // quoting rule has to hold.
          const [byName, bySlug] = await Promise.all([
            supabase.from("categories").select("id").eq("name", category).maybeSingle(),
            supabase.from("categories").select("id").eq("slug", slugify(category)).maybeSingle(),
          ]);
          const retryCat = byName.data ?? bySlug.data;
          if (!retryCat) {
            const found = await findTaxonomyByName(supabase, "categories", category);
            if (!found) throw new Error(`Category error: ${catInsertErr.message}`);
            categoryId = found.id;
          } else {
            categoryId = retryCat.id;
          }
        } else {
          categoryId = newCat.id;
        }
      }
    }

    // Look up existing department first; only insert if not found
    let departmentId: string;
    const providedDepartmentId = formData.get("departmentId")?.toString().trim();

    if (providedDepartmentId) {
      departmentId = providedDepartmentId;
    } else {
      const existingDept = await findTaxonomyByName(supabase, "departments", department);

      if (existingDept) {
        departmentId = existingDept.id;
      } else {
        const { data: newDept, error: deptInsertErr } = await supabase
          .from("departments")
          .insert({ name: department, slug: slugify(department) })
          .select("id")
          .single();
        if (deptInsertErr) {
          // Two `.eq()` reads, never one `.or()` string.
          //
          // This was `.or(`name.eq."${NAME}",slug.eq."${SLUG}"`)`, and the
          // value was interpolated into a PostgREST filter EXPRESSION with
          // hand-written quotes. A name containing `"` or `,` closes the
          // quoted literal and appends filter terms of the caller's choosing —
          // a librarian-authored taxonomy name reaching a query language is
          // the same defect `sanitizeFilterTerm` exists to prevent everywhere
          // else in this app. `.eq()` sends the value as a parameter, so no
          // quoting rule has to hold.
          const [byName, bySlug] = await Promise.all([
            supabase.from("departments").select("id").eq("name", department).maybeSingle(),
            supabase.from("departments").select("id").eq("slug", slugify(department)).maybeSingle(),
          ]);
          const retryDept = byName.data ?? bySlug.data;
          if (!retryDept) {
            const found = await findTaxonomyByName(supabase, "departments", department);
            if (!found) throw new Error(`Department error: ${deptInsertErr.message}`);
            departmentId = found.id;
          } else {
            departmentId = retryDept.id;
          }
        } else {
          departmentId = newDept.id;
        }
      }
    }

    // Previous value, for the audit trail below. `select("file_access")` on a
    // database without the column errors rather than returning undefined, so the
    // read is tolerated and degrades to "unknown" (null) — which only costs the
    // before/after detail in one audit row, never the update itself.
    let previousFileAccess: BookFileAccess | null = null;
    if (fileAccess !== null) {
      const { data: prev } = await supabase
        .from("books")
        .select("file_access")
        .eq("id", bookId)
        .maybeSingle();
      previousFileAccess = prev?.file_access ? toBookFileAccess(prev.file_access) : null;
    }

    // Previous audience, for its own audit row.
    let previousAudience: string | null = null;
    let filesMoved = 0;
    if (audienceScope !== null) {
      const { data: prev, error: prevError } = await supabase
        .from("books")
        .select("audience_scope")
        .eq("id", bookId)
        .maybeSingle();
      previousAudience = prev ? readBookAudience((prev as { audience_scope?: string | null }).audience_scope) : null;

      // Restricting: the FILE moves to protected storage before the audience is
      // saved, and a file that cannot be moved refuses the change (Q-C). Its
      // /files address needs no key, so a members-only book whose file stayed
      // there would be closed in the app and open on the storage server.
      if (audienceScope !== "public") {
        const noColumn = prevError?.code === "42703" || prevError?.code === "PGRST204";
        if (prevError && !noColumn) {
          throw new Error("The book's current audience could not be read. Nothing was changed.");
        }
        // Without the column (pre-0187) the update below refuses the audience,
        // so there is nothing to move for.
        if (!noColumn) {
          const placed = await placeBookFiles(supabase, bookId, "protected", { actorId: user.id, actorRole: role });
          filesMoved = placed.moved;
          if (filesMoved > 0) updateTag(BOOK_ACCESS_TAG);
          if (!placed.ok) throw new Error(placed.error);
        }
      }
    }

    const bookUpdate = {
        title,
        description:  summary,
        author_id:    editAuthorId,
        category_id:  categoryId,
        department_id: departmentId,
        language,
        // Only when the form sent the field: a caller that does not post a
        // year must not erase the stored one (nor, as before, overwrite it
        // with the current year).
        ...(formData.has("year") ? { published_at: yearDate(year) } : {}),
        // The librarian's word that the year is real (0196). Absent → unchanged.
        ...(yearConfirmed === null ? {} : { publication_year_confirmed: yearConfirmed }),
        department, // keep text column for now during transition
        isbn,
        publisher,
        pages,
        tags: parseTags(formData, "tags"),
        seo_title: seoTitle,
        seo_description: seoDescription,
        og_image: ogImage,
        ...(license ? { license } : {}),
        ...(fileAccess === null
          ? {}
          : {
              file_access: fileAccess,
              // The restriction message only exists while the restriction does.
              download_disabled_reason: fileAccess === "public" ? null : downloadReason,
            }),
        ...(audienceScope === null ? {} : { audience_scope: audienceScope }),
        ...coverUpdate, // only included if cover changed/removed
    };

    const runUpdate = (payload: Record<string, unknown>) =>
      supabase.from("books").update(payload).eq("id", bookId).select("id, slug").single();

    let payload: Record<string, unknown> = bookUpdate;
    let { data: book, error: bookError } = await runUpdate(payload);

    // A database without 0196: ordinary editing survives without the flag.
    if (isMissingYearConfirmed(bookError)) {
      const { publication_year_confirmed: _unsaved, ...rest } = payload;
      void _unsaved;
      payload = rest;
      ({ data: book, error: bookError } = await runUpdate(payload));
    }

    // A database without 0187: refuse a restriction outright (never save the
    // rest and report success while the book stays public), and drop an
    // unrestricting `public` — there is nothing to unrestrict there.
    if (
      bookError &&
      (bookError.code === "42703" || bookError.code === "PGRST204") &&
      audienceScope !== null &&
      /audience_scope/i.test(bookError.message ?? "")
    ) {
      if (audienceScope !== "public") {
        throw new Error(
          "Audience could not be saved: this database has not had migration 0187 applied yet. Nothing was changed.",
        );
      }
      const { audience_scope: _dropped, ...rest } = payload;
      void _dropped;
      payload = rest;
      ({ data: book, error: bookError } = await runUpdate(payload));
    }

    // A database that has not received 0131 rejects the whole UPDATE. Retry
    // without the two policy columns so ordinary metadata editing survives — but
    // only tell the librarian it worked if they were not actually trying to
    // restrict the book, because silently discarding that decision would leave
    // them believing a download is blocked when it is not.
    if (bookError && (bookError.code === "42703" || bookError.code === "PGRST204")) {
      if (fileAccess !== null && fileAccess !== "public") {
        throw new Error(
          "File access could not be saved: this database has not had migrations 0131/0151 applied yet. " +
            "Nothing was changed — apply the migrations and try again.",
        );
      }
      const withoutPolicy: Record<string, unknown> = { ...payload };
      delete withoutPolicy.file_access;
      delete withoutPolicy.allow_download;
      delete withoutPolicy.download_disabled_reason;
      ({ data: book, error: bookError } = await runUpdate(withoutPolicy));
    }
    if (bookError) throw new Error(`Book update failed: ${bookError.message}`);
    if (!book) throw new Error("Book update failed: the record no longer exists.");

    // Lifting: the audience is already saved, so a move that fails here leaves
    // an open book in protected storage, which every route reads just as well.
    let releaseFailed = false;
    if (audienceScope === "public" && previousAudience !== null && previousAudience !== "public") {
      const placed = await placeBookFiles(supabase, bookId, "public", { actorId: user.id, actorRole: role });
      filesMoved = placed.moved;
      releaseFailed = !placed.ok;
    }

    await logAdminAction(user.id, "book.update", "books", bookId, { title });

    // A change to who may take the file away is a security-relevant decision, not
    // a metadata edit, so it gets its own audit row with the before/after values.
    // Written only when the value actually moved. `previousAllowDownload` is null
    // only when the column could not be read at all (pre-0131), where there is no
    // transition to report.
    if (fileAccess !== null && previousFileAccess !== null && fileAccess !== previousFileAccess) {
      await logAdminAction(user.id, "book.file_access", "books", bookId, {
        title,
        from: previousFileAccess,
        to: fileAccess,
      });
    }

    // Who a book is for is an access decision, audited on its own row with
    // the before/after values — `book.audience_changed`.
    if (audienceScope !== null && previousAudience !== null && audienceScope !== previousAudience) {
      await logAdminAction(user.id, "book.audience_changed", "books", bookId, {
        title,
        from: previousAudience,
        to: audienceScope,
        filesMoved,
        ...(releaseFailed ? { fileLeftInProtectedStorage: true } : {}),
      });
    }

    // Re-record canonical credits: an edit can change the byline entirely, and
    // a stale credit is worse than an absent one. Same contract as the create
    // path — additive, deferred, non-fatal.
    after(async () => {
      await recordResourceContributors(supabase, {
        resourceType: "book",
        resourceId: bookId,
        byline: author,
        org: await getOrgIdentity(),
      });
    });

    updateTag(BOOK_ACCESS_TAG);
    revalidateBook(book.slug, { affectsHome: true });
    revalidatePath("/admin");
    revalidatePath(EBOOKS_BASE_PATH);
    return { success: true, slug: book.slug };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Book update failed" };
  }
}

// ── addCategory — create a new category (admin only, bypasses RLS) ──
export async function addCategory(name: string): Promise<{ id?: string; name?: string; error?: string }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("books", "write");
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Forbidden" };
  }
  const { supabase, user } = admin;

  const trimmed = name.trim();
  if (!trimmed) return { error: "Category name is required" };

  // Check if already exists
  const { data: existing } = await supabase
    .from("categories")
    .select("id, name")
    .eq("name", trimmed)
    .maybeSingle();

  if (existing) return existing;

  // Insert new
  const { data: newCat, error: insertErr } = await supabase
    .from("categories")
    .insert({ name: trimmed, slug: slugify(trimmed) })
    .select("id, name")
    .single();

  if (insertErr) {
    // Race condition — retry select
    const { data: retryCat } = await supabase
      .from("categories")
      .select("id, name")
      .eq("name", trimmed)
      .single();
    if (retryCat) return retryCat;
    return { error: `Failed to add category: ${insertErr.message}` };
  }

  await logAdminAction(user.id, "category.create", "categories", newCat.id, { name: newCat.name });

  return newCat;
}

// ── addDepartment — create a new department (admin only, bypasses RLS) ──
export async function addDepartment(name: string): Promise<{ id?: string; name?: string; error?: string }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("books", "write");
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Forbidden" };
  }
  const { supabase, user } = admin;

  const trimmed = name.trim();
  if (!trimmed) return { error: "Department name is required" };

  // Check if already exists
  const { data: existing } = await supabase
    .from("departments")
    .select("id, name")
    .eq("name", trimmed)
    .maybeSingle();

  if (existing) return existing;

  // Insert new
  const { data: newDept, error: insertErr } = await supabase
    .from("departments")
    .insert({ name: trimmed, slug: slugify(trimmed) })
    .select("id, name")
    .single();

  if (insertErr) {
    const { data: retryDept } = await supabase
      .from("departments")
      .select("id, name")
      .eq("name", trimmed)
      .single();
    if (retryDept) return retryDept;
    return { error: `Failed to add department: ${insertErr.message}` };
  }

  await logAdminAction(user.id, "department.create", "departments", newDept.id, { name: newDept.name });

  return newDept;
}

// ── Taxonomy Management (Update & Delete) ──────────────────────────

export async function updateCategory(id: string, newName: string): Promise<{ success?: boolean; error?: string }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("books", "write");
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Forbidden" };
  }
  const { supabase, user } = admin;

  const trimmed = newName.trim();
  if (!trimmed) return { error: "Category name is required" };

  // Check for duplicates
  const { data: existing } = await supabase.from("categories").select("id").eq("name", trimmed).neq("id", id).maybeSingle();
  if (existing) return { error: "A category with this name already exists" };

  const { error } = await supabase.from("categories").update({ name: trimmed, slug: slugify(trimmed) }).eq("id", id);
  if (error) return { error: `Failed to update category: ${error.message}` };

  await logAdminAction(user.id, "category.update", "categories", id, { newName: trimmed });
  revalidatePath("/admin");
  // The public subject index, every hub, the sitemaps, the homepage grid and
  // the listings all read categories/departments through cached tags. Without
  // this a rename reached the public site only when the cache expired — and a
  // renamed subject's OLD hub kept answering from the cache meanwhile.
  revalidateTaxonomy();
  return { success: true };
}

export async function deleteCategory(id: string): Promise<{ success?: boolean; error?: string }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("books", "write");
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Forbidden" };
  }
  const { supabase, user } = admin;

  // Check if any book is using this category
  const { count, error: countErr } = await supabase.from("books").select("id", { count: "exact", head: true }).eq("category_id", id);
  if (countErr) return { error: countErr.message };
  if (count && count > 0) return { error: `Cannot delete this category because it is used by ${count} book(s).` };

  const { error } = await supabase.from("categories").delete().eq("id", id);
  if (error) return { error: `Failed to delete category: ${error.message}` };

  await logAdminAction(user.id, "category.delete", "categories", id);
  revalidatePath("/admin");
  // The public subject index, every hub, the sitemaps, the homepage grid and
  // the listings all read categories/departments through cached tags. Without
  // this a rename reached the public site only when the cache expired — and a
  // renamed subject's OLD hub kept answering from the cache meanwhile.
  revalidateTaxonomy();
  return { success: true };
}

export async function updateDepartment(id: string, newName: string): Promise<{ success?: boolean; error?: string }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("books", "write");
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Forbidden" };
  }
  const { supabase, user } = admin;

  const trimmed = newName.trim();
  if (!trimmed) return { error: "Department name is required" };

  // Check for duplicates
  const { data: existing } = await supabase.from("departments").select("id").eq("name", trimmed).neq("id", id).maybeSingle();
  if (existing) return { error: "A department with this name already exists" };

  const { error } = await supabase.from("departments").update({ name: trimmed, slug: slugify(trimmed) }).eq("id", id);
  if (error) return { error: `Failed to update department: ${error.message}` };

  // Also update text column in books for backward compatibility
  await supabase.from("books").update({ department: trimmed }).eq("department_id", id);

  await logAdminAction(user.id, "department.update", "departments", id, { newName: trimmed });
  revalidatePath("/admin");
  // The public subject index, every hub, the sitemaps, the homepage grid and
  // the listings all read categories/departments through cached tags. Without
  // this a rename reached the public site only when the cache expired — and a
  // renamed subject's OLD hub kept answering from the cache meanwhile.
  revalidateTaxonomy();
  return { success: true };
}

export async function deleteDepartment(id: string): Promise<{ success?: boolean; error?: string }> {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission("books", "write");
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Forbidden" };
  }
  const { supabase, user } = admin;

  // Check if any book is using this department
  const { count, error: countErr } = await supabase.from("books").select("id", { count: "exact", head: true }).eq("department_id", id);
  if (countErr) return { error: countErr.message };
  if (count && count > 0) return { error: `Cannot delete this department because it is used by ${count} book(s).` };

  const { error } = await supabase.from("departments").delete().eq("id", id);
  if (error) return { error: `Failed to delete department: ${error.message}` };

  await logAdminAction(user.id, "department.delete", "departments", id);
  revalidatePath("/admin");
  // The public subject index, every hub, the sitemaps, the homepage grid and
  // the listings all read categories/departments through cached tags. Without
  // this a rename reached the public site only when the cache expired — and a
  // renamed subject's OLD hub kept answering from the cache meanwhile.
  revalidateTaxonomy();
  return { success: true };
}
