"use client";

import { useTranslations } from "next-intl";
import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { saveBookRecord } from "@/app/(admin)/admin/(protected)/books/actions";
import { extractBookMetadata } from "@/app/actions/ai-extraction";
import { deleteZimaFile } from "@/app/actions/upload";
import {
  departments as defaultDepartments,
  makeUid,
  bookFolder,
  bookPdfPath,
  bookCoverPath,
  LICENSE_OPTIONS,
} from "@/lib/book-utils";
import TagInput from "@/components/ui/core/TagInput";
import {
  Field,
  FormSection,
  FormSelect,
  StickyActionBar,
  ButtonBusy,
  UploadProgress,
  BTN_PRIMARY,
  BTN_QUIET,
  LABEL_CLASS,
  TEXTAREA_CLASS,
  HINT_CLASS,
  Switch,
  useDirtyGuard,
  useWideContext,
} from "@/components/admin/kit/form";
import {
  uploadWithProgress,
  type UploadProgress as Transfer,
} from "@/lib/upload-progress";
import { uploadChunked } from "@/lib/upload-chunked";
import { MAX_UPLOAD_BYTES } from "@/lib/uploads/state";
import { EBOOKS_BASE_PATH, EBOOKS_REVIEW_PATH } from "@/lib/admin/ebooks-url";
import { getPdfPageCount, isPdfFile } from "@/lib/pdf-client-utils";
import AuthorPicker, { type AuthorSelection } from "@/components/admin/books/AuthorPicker";
import DuplicateAlert, { type DuplicateOverride } from "@/components/admin/books/DuplicateAlert";
import PdfField from "@/components/admin/books/form/PdfField";
import CoverField from "@/components/admin/books/form/CoverField";
import { formatBytes } from "@/components/admin/books/form/files";
import { useDuplicateCheck } from "@/components/admin/books/use-duplicate-check";
import { hashFile } from "@/lib/books/duplicate-detection/client-hash";
import { validateIsbn } from "@/lib/books/duplicate-detection/normalize";
import { buildPreflight } from "@/lib/books/upload-preflight";
import { Upload } from "lucide-react";
import { BOOK_LANGUAGES } from "@/lib/books/language";
import AiAssistant, { type AiField } from "./single/AiAssistant";
import UploadAside, { type RecentBook } from "./single/UploadAside";
import UploadDone from "./single/UploadDone";

// The one vocabulary — shared with the normalizer and the SEO builder so a
// third spelling cannot enter through this form.
const LANGUAGES = BOOK_LANGUAGES;

/** Pre-filled, not entered. See `yearTouched`. */
const DEFAULT_YEAR = String(new Date().getFullYear());

/** THE cap, imported rather than restated. A client limit above the server's is
 *  how a file gets fully uploaded before being refused — and this one was: it
 *  allowed exactly 100 MiB, the one size storage rejects. */
const MAX_PDF_BYTES = MAX_UPLOAD_BYTES;
const RECOMMENDED_PDF_BYTES = 25 * 1024 * 1024;
const MAX_COVER_BYTES = 5 * 1024 * 1024;
const COVER_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

type Phase = "idle" | "uploading-pdf" | "uploading-cover" | "saving" | "done";
type PublishMode = "published" | "pending_review";

/* ── Upload progress ──────────────────────────────────────────────────────
   Named steps AND real bytes. The transport is `XMLHttpRequest`
   (`lib/upload-progress.ts`) precisely so this can be determinate:
   the previous `fetch` reported nothing while a 40 MB PDF went out, and the
   panel could only repeat the step's own label beside a spinner. The panel
   itself is `components/admin/kit/form/UploadProgress.tsx`, shared with the
   book edit form, which had a second copy of the same stepper. */
/*
   FINALIZING IS A STEP, NOT A PAUSE.

   The rail used to end the PDF step when the last byte left the browser, which
   is when the server's work STARTS: assembling twenty parts, hashing 95 MB,
   a malware reputation lookup, a duplicate query and the transfer into storage.
   All of that was represented by a bar sitting at 100% with an unchanging
   label, so the operator could not tell a working upload from a dead one — the
   reported "reaches 100% but stays loading". It is now its own step, with the
   sub-phase the server reports (`progress.finalizing` / `progress.storing`).

   `uploading-cover` stays on the rail even for a book without one, as it always
   has: a rail whose length changes with the form's contents is harder to read
   than one step that never lights up. */
const PHASE_STEPS = ["uploading-pdf", "finalizing", "uploading-cover", "saving"] as const;

/** The label under the bar for whichever stage the transfer is actually in. */
function processingKey(stage: Transfer["stage"] | undefined): string {
  switch (stage) {
    case "storing":
      return "progress.storing";
    case "saving":
      return "progress.savingRecord";
    case "finalizing":
      return "progress.finalizing";
    default:
      return "progress.processing";
  }
}

export default function UploadForm({
  recentBooks = [],
  initialTitle = "",
}: { recentBooks?: RecentBook[]; initialTitle?: string } = {}) {
  const router = useRouter();
  const supabase = createClient();

  const [phase, setPhase] = useState<Phase>("idle");
  /* Byte progress for whichever file is in flight, plus its name — the readout
     answers "which file, how far" and both halves are wrong without the other. */
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [transferName, setTransferName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [publishMode, setPublishMode] = useState<PublishMode>("published");
  // Library policy (migration 0131). Defaults to on: a new book is downloadable
  // unless a librarian decides otherwise, which is what every existing book is.
  const [allowDownload, setAllowDownload] = useState(true);
  const [downloadReason, setDownloadReason] = useState("");
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [coverMeta, setCoverMeta] = useState<{ name: string; size: number } | null>(null);
  const [pdfMeta, setPdfMeta] = useState<{ name: string; size: number } | null>(null);
  const [deptList, setDeptList] = useState<string[]>(defaultDepartments);
  const [catList, setCatList] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiFilled, setAiFilled] = useState<AiField[]>([]);
  const [detectedPages, setDetectedPages] = useState<number | null>(null);
  const [isDetectingPages, setIsDetectingPages] = useState(false);

  /* ── Fields the duplicate gate reads ──────────────────────────────────
     These five are controlled, and the rest of the form stays uncontrolled.
     The split is not cosmetic: the detector has to see the record as it is
     being typed, and a ref only reports its value when something asks. Every
     other field (summary, language, pages, tags) has no bearing on identity,
     so it keeps the cheaper uncontrolled shape it already had. */
  const [title, setTitle] = useState(initialTitle);
  const [author, setAuthor] = useState<AuthorSelection>({ id: null, name: "" });
  const [isbn, setIsbn] = useState("");
  const [publisher, setPublisher] = useState("");
  const [year, setYear] = useState(DEFAULT_YEAR);
  /* The year box ships pre-filled with the current year, which is a DEFAULT and
     not an answer. Without this flag the AI assistant would refuse to correct
     it — "do not overwrite what the librarian typed" would silently become "do
     not overwrite what the form typed". */
  const [yearTouched, setYearTouched] = useState(false);
  const [category, setCategory] = useState("");
  const [department, setDepartment] = useState("");
  /* Not read by the gate, but shown in the preview beside the form. */
  const [language, setLanguage] = useState<string>("Khmer");
  const [pages, setPages] = useState("1");

  /* sha256 of the chosen PDF, computed locally so "this file is already in the
     library" is answerable BEFORE the transfer, not after it. Null is a real
     state — a plain-http session has no SubtleCrypto — and simply means the
     file-identity check waits for the server. */
  const [contentHash, setContentHash] = useState<string | null>(null);
  const [hashing, setHashing] = useState(false);
  const [duplicateOverride, setDuplicateOverride] = useState<DuplicateOverride>(null);

  const t = useTranslations("adminUpload.single");
  const tf = useTranslations("adminForm");
  const wide = useWideContext();

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const summaryInputRef = useRef<HTMLTextAreaElement>(null);
  /* Enter, a click and a double click can all reach the handler before React
     has re-rendered with `disabled`. The ref closes that window; `phase` alone
     does not. */
  const inFlight = useRef(false);
  /* Files already in storage that no database row references yet. Non-null only
     between the upload finishing and the save succeeding. */
  const storedForCleanup = useRef<{ pdfUrl: string; coverUrl: string | null } | null>(null);
  /* Set when the book saved but something optional did not. The success screen
     holds instead of redirecting when this is set — see handleSubmit. */
  const [saveWarning, setSaveWarning] = useState<string | null>(null);

  const refreshLists = useCallback(async () => {
    const [deptRes, catRes] = await Promise.all([
      supabase.from("departments").select("name").order("name", { ascending: true }),
      supabase.from("categories").select("name").order("name", { ascending: true }),
    ]);
    if (deptRes.data && deptRes.data.length > 0)
      setDeptList(deptRes.data.map((d: { name: string }) => d.name));
    if (catRes.data && catRes.data.length > 0)
      setCatList(catRes.data.map((c: { name: string }) => c.name));
  }, [supabase]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => {
      void refreshLists();
    }, 0);
    window.addEventListener("ptec:categories-changed", refreshLists);
    window.addEventListener("ptec:departments-changed", refreshLists);
    return () => {
      window.clearTimeout(initialRefresh);
      window.removeEventListener("ptec:categories-changed", refreshLists);
      window.removeEventListener("ptec:departments-changed", refreshLists);
    };
  }, [refreshLists]);

  /**
   * Single owner for the cover's object URL.
   *
   * This effect's cleanup runs both when `coverPreview` changes and on unmount,
   * so it already covers replace, remove and navigate-away. The pick/remove
   * handlers used to revoke as well, which meant every swap revoked the same
   * URL twice — harmless, but it made the lifetime look like it had three
   * owners and forced `coverPreview` into acceptCover's dependency list,
   * rebuilding that callback on every preview change.
   */
  useEffect(() => {
    if (!coverPreview) return;
    return () => URL.revokeObjectURL(coverPreview);
  }, [coverPreview]);

  const busy = phase !== "idle";

  /*
    Leave-page guard. This form can hold a 100 MB PDF picked minutes ago and
    a page of typed metadata; closing the tab or reloading used to drop all
    of it without a word. Anything typed or picked counts, and so does an
    upload in flight. Once the book is saved ("done") there is nothing to lose.
  */
  const [touched, setTouched] = useState(false);
  useDirtyGuard(phase !== "done" && (busy || touched || Boolean(pdfMeta) || Boolean(coverMeta)));

  /* ── The duplicate gate ────────────────────────────────────────────────
     Debounced, server-side, and advisory: `saveBookRecord` re-runs the same
     detector at insert time, so nothing here is load-bearing for correctness.
     What it is load-bearing for is the librarian's time — being told after a
     40 MB upload is the failure this replaces. */
  const duplicates = useDuplicateCheck({
    title,
    author: author.name,
    isbn,
    publisher,
    year,
    contentHash: contentHash ?? undefined,
  });

  const isbnAssessment = validateIsbn(isbn);
  const duplicateResult = duplicates.result;
  const blockedByDuplicate = Boolean(duplicateResult?.blocked);
  const overrideSatisfies =
    blockedByDuplicate &&
    duplicateResult?.top != null &&
    duplicateOverride?.acknowledgedBookId === duplicateResult.top.bookId &&
    // A byte-identical PDF is never overridable — the server refuses it too.
    !duplicateResult.top.signals.includes("content_hash");

  /* The only state in which the primary action is disabled. A blocking match
     is not a validation error the librarian can fix in the form — the record
     already exists — so leaving the button live would promise something the
     server will refuse. Every other finding stays submittable on purpose:
     disabling a button is how a form stops explaining itself. */
  const saveBlocked = blockedByDuplicate && !overrideSatisfies;

  const preflight = buildPreflight({
    pdf: {
      chosen: Boolean(pdfMeta),
      sizeBytes: pdfMeta?.size ?? 0,
      overSize: (pdfMeta?.size ?? 0) > MAX_PDF_BYTES,
      overRecommended: (pdfMeta?.size ?? 0) > RECOMMENDED_PDF_BYTES,
    },
    pages: { detecting: isDetectingPages || hashing, detected: detectedPages },
    title,
    author: { name: author.name, canonicalId: author.id },
    category,
    department,
    isbn: { raw: isbn, status: isbnAssessment.status },
    duplicates:
      duplicates.state === "ready" && duplicateResult
        ? {
            state: "ready",
            blocked: duplicateResult.blocked,
            count: duplicateResult.matches.length,
            confidence: duplicateResult.top?.confidence ?? null,
          }
        : duplicates.state === "error"
          ? { state: "error" }
          : { state: duplicates.state === "checking" ? "checking" : "idle" },
  });

  /* ── PDF ─────────────────────────────────────────────────────────────── */

  const acceptPdf = useCallback(
    async (file: File | null | undefined) => {
      setAiError(null);
      setError(null);
      setDetectedPages(null);
      setAiFilled([]);
      // A new file invalidates both the identity of the old one and any
      // acknowledgement made about it.
      setContentHash(null);
      setDuplicateOverride(null);

      if (!file) {
        setPdfMeta(null);
        return;
      }
      // Validate BEFORE anything else: refusing a 120 MB file after it has been
      // read is the worst possible order.
      if (!isPdfFile(file)) {
        setPdfMeta(null);
        if (pdfInputRef.current) pdfInputRef.current.value = "";
        setError(t("err.pdfOnly"));
        return;
      }
      if (file.size > MAX_PDF_BYTES) {
        setPdfMeta(null);
        if (pdfInputRef.current) pdfInputRef.current.value = "";
        setError(t("err.pdfTooLarge", { size: formatBytes(file.size), limit: formatBytes(MAX_PDF_BYTES) }));
        return;
      }

      setPdfMeta({ name: file.name, size: file.size });

      setIsDetectingPages(true);
      try {
        const count = await getPdfPageCount(file);
        if (count && count > 0) {
          setPages(String(count));
          setDetectedPages(count);
        }
      } catch (err) {
        console.warn("[UploadForm] Could not detect pages:", err);
      } finally {
        setIsDetectingPages(false);
      }

      // Fingerprint last: it is the slowest of the three local reads and the
      // only one whose absence degrades gracefully.
      setHashing(true);
      try {
        setContentHash(await hashFile(file));
      } finally {
        setHashing(false);
      }
    },
    [t],
  );

  /* ── Cover ───────────────────────────────────────────────────────────── */

  const acceptCover = useCallback(
    (file: File | null | undefined) => {
      setError(null);
      if (!file) {
        setCoverPreview(null);
        setCoverMeta(null);
        return;
      }
      if (!COVER_TYPES.includes(file.type)) {
        if (coverInputRef.current) coverInputRef.current.value = "";
        setError(t("err.coverType"));
        return;
      }
      if (file.size > MAX_COVER_BYTES) {
        if (coverInputRef.current) coverInputRef.current.value = "";
        setError(t("err.coverSize"));
        return;
      }
      setCoverPreview(URL.createObjectURL(file));
      setCoverMeta({ name: file.name, size: file.size });
    },
    [t],
  );

  function removeCover() {
    setCoverPreview(null);
    setCoverMeta(null);
    if (coverInputRef.current) coverInputRef.current.value = "";
  }

  /* ── AI metadata assistant ───────────────────────────────────────────── */

  async function handleAutoFill() {
    const file = pdfInputRef.current?.files?.[0];
    if (!file) {
      setAiError(t("chooseFirst"));
      return;
    }

    setAiLoading(true);
    setAiError(null);
    try {
      // Run AI extraction and page count detection in parallel — the page
      // count is local (sub-100ms) while the AI call takes a few seconds,
      // so the page count will usually be ready before the AI response.
      const fd = new FormData();
      fd.set("pdf", file);
      const [res, pageCount] = await Promise.all([
        extractBookMetadata(fd),
        detectedPages ? Promise.resolve(null) : getPdfPageCount(file),
      ]);

      if ("error" in res) {
        setAiError(res.error);
        return;
      }

      const { title: aiTitle, author: aiAuthor, year: aiYear, language: aiLanguage, summary } = res.data;
      // Only fields the model actually returned a value for are filled, and
      // never category/department
      // (this library's taxonomy is too specific for the model to guess).
      const filled: AiField[] = [];
      // A value the librarian has already typed is the human answer and wins.
      // The model fills BLANKS; it does not correct people. (§11)
      if (aiTitle && !title.trim()) {
        setTitle(aiTitle);
        filled.push("title");
      }
      if (aiAuthor && !author.name.trim()) {
        // Never carries a canonical id: the model produced a string, not a
        // decision about which person in the collection this is.
        setAuthor({ id: null, name: aiAuthor });
        filled.push("author");
      }
      if (aiYear && (!year.trim() || !yearTouched)) {
        setYear(String(aiYear));
        filled.push("year");
      }
      if (aiLanguage && (LANGUAGES as readonly string[]).includes(aiLanguage)) {
        setLanguage(aiLanguage);
        filled.push("language");
      }
      if (summary && summaryInputRef.current && !summaryInputRef.current.value.trim()) {
        summaryInputRef.current.value = summary;
        filled.push("summary");
      }

      // Fill pages if not already detected from the file pick.
      if (pageCount) {
        setPages(String(pageCount));
        setDetectedPages(pageCount);
      }
      if (pageCount || detectedPages) filled.push("pages");

      setAiFilled(filled);
    } finally {
      setAiLoading(false);
    }
  }

  /* ── Submit ──────────────────────────────────────────────────────────── */

  /**
   * Give back a COVER this submission stored but no record claimed.
   *
   * THE PDF IS DELIBERATELY NOT DELETED HERE ANY MORE.
   *
   * This function used to delete both files whenever the save threw, and that
   * is not a decision a browser can make correctly. A save request can fail
   * from the browser's point of view — a timeout, a refresh, a phone changing
   * cells — while the insert on the server succeeded, and the file it deleted
   * was then the one a live `books` row pointed at. The librarian's next
   * discovery was a book in the catalogue whose PDF 404s, which is strictly
   * worse than a stray file.
   *
   * The PDF's fate now belongs to the upload session (migration 0132). A save
   * that fails leaves the session in STORED — "these bytes are in storage and
   * no row references them" — which is a state the reconciler can evaluate
   * against the database, hours later, when the answer is knowable. Retrying
   * the save reuses the same file rather than uploading a second copy.
   *
   * The cover has none of that ambiguity: it is only ever referenced by the row
   * this very call was creating, and it is a thumbnail.
   */
  async function discardStoredFiles() {
    const stored = storedForCleanup.current;
    if (!stored) return;
    storedForCleanup.current = null;
    if (!stored.coverUrl) return;
    await deleteZimaFile(stored.coverUrl).catch(() => undefined);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    setError(null);

    const form = e.currentTarget;
    const formData = new FormData(form);

    const pdf = formData.get("pdf");
    if (!(pdf instanceof File) || pdf.size === 0) { setError(t("err.pdfRequired")); return; }
    if (!isPdfFile(pdf)) { setError(t("err.pdfOnly")); return; }
    if (pdf.size > MAX_PDF_BYTES) {
      setError(t("err.pdfTooLarge", { size: formatBytes(pdf.size), limit: formatBytes(MAX_PDF_BYTES) }));
      return;
    }

    const cover = formData.get("cover");
    const hasCover = cover instanceof File && cover.size > 0;
    if (hasCover) {
      if (!COVER_TYPES.includes((cover as File).type)) { setError(t("err.coverType")); return; }
      if ((cover as File).size > MAX_COVER_BYTES) { setError(t("err.coverSize")); return; }
    }

    const submittedTitle = title.trim();
    if (!submittedTitle) {
      setError(t("err.titleRequired"));
      titleInputRef.current?.focus();
      return;
    }

    /* Every field the server refuses on is checked HERE, before the first byte
       moves. `saveBookRecord` throws "department is required" after the PDF and
       the cover are already in storage, which leaves two orphaned objects and
       asks the librarian to re-pick a 40 MB file to fix a dropdown. The server
       checks remain the authority; this is the same answer, arrived at while it
       is still free. */
    const submittedCategory = category.trim();
    const submittedDepartment = department.trim();
    if (!submittedCategory) {
      setError(t("err.categoryRequired"));
      return;
    }
    if (!submittedDepartment) {
      setError(t("err.departmentRequired"));
      return;
    }

    /* A debounce window is not a decision point. Re-check with the record as
       it stands NOW, before a byte is uploaded — the librarian may have typed
       the ISBN a moment ago, or another cataloguer may have saved the same
       book while this form sat open. */
    const fresh = await duplicates.runNow();
    if (fresh?.blocked && fresh.top) {
      const overridable = !fresh.top.signals.includes("content_hash");
      const acknowledged =
        overridable && duplicateOverride?.acknowledgedBookId === fresh.top.bookId;
      if (!acknowledged) {
        setError(
          overridable
            ? t("err.duplicateIsbn", { title: fresh.top.title })
            : t("err.duplicateFile", { title: fresh.top.title }),
        );
        return;
      }
    }

    inFlight.current = true;
    try {
      setPhase("uploading-pdf");
      /* From state, not `formData`: these two are controlled inputs, so state
         is the value the librarian actually chose. The old `formData` read
         returned null and fell back to "uncategorized", which silently filed
         every book under the wrong storage folder. */
      const categoryName = submittedCategory;
      const uid = makeUid();
      const folder = bookFolder(categoryName, submittedTitle, uid);
      const pdfPath = bookPdfPath(folder);

      setTransferName(pdf.name);
      setTransfer(null);
      const { url: pdfPublicUrl, contentHash: uploadedHash, uploadId } = await uploadChunked<{
        url: string;
        contentHash?: string;
        uploadId: string;
      }>("/api/admin/upload/chunk", pdf, pdfPath, {
        onProgress: setTransfer,
        fallbackError: (status) => `PDF upload failed (${status})`,
        extraFields: { target: "private" },
      });

      let coverUrl: string | null = null;
      let coverFailure: string | null = null;
      if (hasCover) {
        setPhase("uploading-cover");
        const coverFile = cover as File;
        const coverPath = bookCoverPath(folder, coverFile.name);
        try {
          const coverPayload = new FormData();
          coverPayload.set("file", coverFile);
          coverPayload.set("key", coverPath);
          coverPayload.set("target", "public");

          setTransferName(coverFile.name);
          setTransfer(null);
          const { url: uploadedCoverUrl } = await uploadWithProgress<{ url: string }>(
            "/api/admin/upload",
            coverPayload,
            {
              onProgress: setTransfer,
              fallbackError: (status) => `Cover upload failed (${status})`,
            },
          );
          coverUrl = uploadedCoverUrl;
        } catch (coverErr) {
          // The cover is optional and the PDF is already stored — losing the
          // whole upload over a thumbnail would be the wrong trade. But it was
          // only ever `console.warn`ed, so the book was saved without its cover
          // and nobody was told: the librarian saw an unqualified success and
          // found a placeholder in the catalogue later. Carried to the success
          // screen instead.
          console.warn("Cover upload failed:", coverErr instanceof Error ? coverErr.message : coverErr);
          coverFailure = coverErr instanceof Error ? coverErr.message : String(coverErr);
        }
      }

      setPhase("saving");
      setTransfer(null);
      setTransferName(null);
      // The PDF is in storage and the session knows it. Only the cover is this
      // function's to take back — see discardStoredFiles.
      storedForCleanup.current = { pdfUrl: pdfPublicUrl, coverUrl };
      const res = await saveBookRecord({
        title:      submittedTitle,
        author:     author.name,
        authorId:   author.id ?? undefined,
        department: submittedDepartment,
        category:   submittedCategory,
        language:   (formData.get("language")   as string) ?? "",
        summary:    (formData.get("summary")    as string) ?? "",
        isbn,
        publisher,
        year,
        pages:      (formData.get("pages")      as string) ?? "",
        fileUrl:    pdfPublicUrl,
        fileSizeKb: String(Math.round(pdf.size / 1024)),
        coverUrl:   coverUrl ?? "",
        tags:       (formData.get("tags")       as string) ?? "",
        // The server's own hash of the uploaded bytes, not the browser's:
        // the record must record what storage actually holds.
        contentHash: uploadedHash ?? contentHash ?? "",
        // See migration 0128: recorded, never recomputed from the title.
        storageFolder: folder,
        // Closes the two-phase commit (migration 0132): the session moves to
        // COMPLETED with this book's id, so a repeat of this submit is answered
        // with the same book instead of inserting a second one.
        uploadId,
        status:     publishMode,
        // Written as file_access (0151), never as allow_download: the
        // database derives the legacy column from this one. The upload form
        // deliberately offers only the two states it can mean — a librarian
        // uploading a file is not simultaneously saying the library holds
        // no file for it. Catalogue-only is set on the edit form, which is
        // where a rights decision is actually taken.
        fileAccess: allowDownload ? ("public" as const) : ("read_online" as const),
        downloadDisabledReason: allowDownload ? null : downloadReason.trim() || null,
        license:    (formData.get("license")    as string) ?? "",
        // Carried only when it matches the blocking match the form showed;
        // the server re-checks that it still does.
        duplicateOverride: overrideSatisfies && duplicateOverride ? duplicateOverride : undefined,
      });
      if (res && "error" in res) throw new Error(res.error);
      if (res && "success" in res) {
        // The row now owns the files; nothing to undo.
        storedForCleanup.current = null;
        /*
          Land where the work continues, not on the artefact.
          A published book used to redirect to its own public page — which
          answered "did it work?" and nothing else: to add the next book, or
          check the one just added against the rest of the collection, the
          librarian had to navigate back into the admin panel. Published books
          return to the collection; pending ones go to the queue that now owns
          them (they 404 on the public page anyway).
        */
        setPhase("done");
        if (coverFailure) {
          // Do not navigate past a message the librarian has to act on. The
          // book exists and is correct apart from its cover; they need to know
          // that now, while they still have the file to hand.
          setSaveWarning(t("err.coverNotSaved", { reason: coverFailure }));
          router.refresh();
          return;
        }
        router.push(publishMode === "pending_review" ? EBOOKS_REVIEW_PATH : EBOOKS_BASE_PATH);
        // The new record must be visible on arrival; the page is cached.
        router.refresh();
        return;
      }
      // Neither shape came back — treat as a failure rather than silently
      // leaving the form in "saving".
      throw new Error(t("err.uploadFailed"));
    } catch (err) {
      /* Report FIRST, tidy up after — and never await the tidying.
         A save that fails after the upload leaves a PDF and a cover in storage
         that no row will ever reference — the state the librarian reported:
         "PDF and cover already uploaded to storage but it says error". Retrying
         then stores a SECOND copy, and the first is invisible to every admin
         screen. But the cleanup is a network call to storage, on a path where
         storage may be exactly what just failed: awaiting it here held the form
         on its spinner for the whole timeout before the error appeared, which
         reads as a hang. The librarian's error is due now; the housekeeping is
         not, and nothing downstream depends on when it finishes. */
      setPhase("idle");
      setTransfer(null);
      setTransferName(null);
      setError(err instanceof Error ? err.message : t("err.uploadFailed"));
      void discardStoredFiles();
    } finally {
      inFlight.current = false;
    }
  }

  const submitLabel =
    publishMode === "published" ? t("submitPublish") : t("submitForReview");
  const busyLabel =
    phase === "uploading-pdf"
      ? t("phaseStep.uploading-pdf")
      : phase === "uploading-cover"
        ? t("phaseStep.uploading-cover")
        : t("phaseStep.saving");

  if (phase === "done") {
    return <UploadDone published={publishMode === "published"} warning={saveWarning} />;
  }

  /* A picked cover names itself; a detected page count is worth showing, the
     "1" the box starts with is not. */
  const aside = (
    <UploadAside
      preview={{
        cover: coverPreview,
        title: title.trim(),
        author: author.name.trim(),
        category,
        facts: [
          year.trim(),
          LANGUAGES.includes(language as (typeof LANGUAGES)[number])
            ? tf(`language.${language}` as "language.Khmer")
            : language,
          Number(pages) > 1 ? t("pageCount", { count: Number(pages) }) : "",
        ]
          .filter(Boolean)
          .join(" · "),
      }}
      preflight={preflight}
      recentBooks={recentBooks}
    />
  );

  return (
    <form
      onSubmit={handleSubmit}
      onInput={() => {
        if (!touched) setTouched(true);
      }}
      noValidate
      className="af-cols"
      data-aside={wide ? "" : undefined}
    >
      <div className="af-main">
        <div className="af-panel">
          <UploadProgress
            className="mb-6"
            steps={PHASE_STEPS.map((id) => ({ id, label: t(`phaseStep.${id}`) }))}
            /* "done" is impossible here — the success screen returns above.
               While the PDF is in flight the rail follows the SERVER's stage, not
               the form's: once the bytes are gone the honest answer is "finalizing",
               and that is a different step from "uploading". */
            currentId={
              phase === "idle"
                ? null
                : phase === "uploading-pdf" && transfer && transfer.stage !== "sending"
                  ? "finalizing"
                  : phase
            }
            transfer={transfer}
            fileName={transferName}
            processingLabel={t(processingKey(transfer?.stage))}
            transferredLabel={(done, total) => t("progress.transferred", { done, total })}
            announceLabel={(current, total, label) =>
              t("progress.step", { current, total, label })
            }
          />

          <FormSection title={t("files")} description={t("filesSub")}>
            <div className="af-rows">
              <PdfField
                id="book-pdf"
                name="pdf"
                inputRef={pdfInputRef}
                file={pdfMeta?.name ?? null}
                detail={
                  pdfMeta &&
                  [
                    t("pdfReady"),
                    formatBytes(pdfMeta.size),
                    isDetectingPages
                      ? t("detectingPages")
                      : detectedPages
                        ? t("pageCount", { count: detectedPages })
                        : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")
                }
                warning={pdfMeta && pdfMeta.size > RECOMMENDED_PDF_BYTES ? t("largeFileWarning") : undefined}
                limit={formatBytes(MAX_PDF_BYTES)}
                busy={busy}
                required
                onPick={(file) => void acceptPdf(file)}
              />
              {pdfMeta && (
                <AiAssistant
                  loading={aiLoading}
                  busy={busy}
                  filled={aiFilled}
                  error={aiError}
                  onRun={handleAutoFill}
                />
              )}
              <CoverField
                id="book-cover"
                name="cover"
                inputRef={coverInputRef}
                src={coverPreview}
                detail={coverMeta && `${coverMeta.name} · ${formatBytes(coverMeta.size)}`}
                busy={busy}
                onPick={acceptCover}
                onRemove={removeCover}
              />
            </div>
          </FormSection>

          <FormSection title={t("bookDetails")} description={t("bookDetailsSub")}>
            <div className="af-fields">
              <div>
                <Field label={t("field.title")} required>
                  {(p) => (
                    <input
                      {...p}
                      ref={titleInputRef}
                      name="title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={t("field.titlePlaceholder")}
                    />
                  )}
                </Field>
                {/* The gate. It is not tied to the file: a librarian who types
                    the title first is warned first. It renders nothing until
                    there is enough of a record to check. */}
                <DuplicateAlert
                  snapshot={duplicates}
                  override={duplicateOverride}
                  onOverrideChange={setDuplicateOverride}
                  className="mt-3"
                />
              </div>

              {/* Each row is a related pair: identity, publication, taxonomy,
                  then what the book physically is. */}
              <div className="af-pair">
                {/* The picker owns its own `<input>`, so `Field` is told which
                    id to label rather than handing one out. */}
                <Field
                  label={t("field.author")}
                  required
                  htmlFor="book-author"
                  /* Empty, the picker shows its own advice. */
                  hint={!author.id && author.name.trim() ? t("field.authorHint") : undefined}
                >
                  <AuthorPicker
                    id="book-author"
                    value={author}
                    onChange={setAuthor}
                    disabled={busy}
                    required
                    placeholder={t("field.authorPlaceholder")}
                    ariaLabel={t("field.author")}
                  />
                </Field>

                <Field
                  label={t("field.isbn")}
                  hint={isbnAssessment.status === "valid" ? t("field.isbnValid") : undefined}
                  /* An unverifiable check digit is worth saying and never worth
                     refusing a book over — a real printed ISBN can be wrong. */
                  error={isbnAssessment.status === "invalid" ? t("field.isbnInvalid") : undefined}
                >
                  {(p) => (
                    <input
                      {...p}
                      name="isbn"
                      value={isbn}
                      onChange={(e) => setIsbn(e.target.value)}
                      inputMode="numeric"
                      placeholder={t("optional")}
                    />
                  )}
                </Field>

                <Field label={t("field.publisher")}>
                  {(p) => (
                    <input
                      {...p}
                      name="publisher"
                      value={publisher}
                      onChange={(e) => setPublisher(e.target.value)}
                      placeholder={t("optional")}
                    />
                  )}
                </Field>

                <Field label={t("field.year")}>
                  {(p) => (
                    <input
                      {...p}
                      name="year"
                      type="number"
                      min="1900"
                      max="2099"
                      value={year}
                      onChange={(e) => {
                        setYear(e.target.value);
                        setYearTouched(true);
                      }}
                    />
                  )}
                </Field>

                <FormSelect
                  name="category"
                  label={t("field.category")}
                  required
                  options={catList}
                  value={category}
                  onChange={setCategory}
                  disabled={busy}
                />
                <FormSelect
                  name="department"
                  label={t("field.department")}
                  required
                  options={deptList}
                  value={department}
                  onChange={setDepartment}
                  disabled={busy}
                />
                <FormSelect
                  name="language"
                  label={t("field.language")}
                  required
                  options={LANGUAGES.map((value) => ({ value, label: tf(`language.${value}`) }))}
                  value={language}
                  onChange={setLanguage}
                  disabled={busy}
                />
                <Field
                  label={t("field.pages")}
                  hint={
                    isDetectingPages
                      ? t("detectingPages")
                      : detectedPages
                        ? t("detectedPages", { count: detectedPages })
                        : undefined
                  }
                >
                  {(p) => (
                    <input
                      {...p}
                      name="pages"
                      type="number"
                      min="1"
                      value={pages}
                      onChange={(e) => setPages(e.target.value)}
                    />
                  )}
                </Field>
                <FormSelect
                  name="license"
                  label={t("field.license")}
                  options={LICENSE_OPTIONS.map(({ value }) => ({
                    value,
                    label: tf(`license.${value || "none"}` as "license.none"),
                  }))}
                  defaultValue=""
                  disabled={busy}
                  className="af-wide"
                />
              </div>

              <Field label={t("field.summary")}>
                {(p) => (
                  <textarea
                    {...p}
                    ref={summaryInputRef}
                    name="summary"
                    rows={4}
                    className={TEXTAREA_CLASS}
                    placeholder={t("field.summaryPlaceholder")}
                  />
                )}
              </Field>

              {/* TagInput names its own box, so its heading is not a <label>:
                  one pointing at an id nothing renders is worse than none. */}
              <div>
                <span className={LABEL_CLASS}>{t("field.keywords")}</span>
                <TagInput
                  name="tags"
                  placeholder={t("field.keywordsPlaceholder")}
                  disabled={busy}
                  placement="top"
                />
                <p className={HINT_CLASS}>{t("field.keywordsHint")}</p>
              </div>
            </div>
          </FormSection>

          <FormSection title={t("publication")} description={t("publicationSub")}>
            <fieldset>
              <legend className="sr-only">{t("visibility")}</legend>
              {(["published", "pending_review"] as const).map((mode) => (
                <label key={mode} className="af-choice">
                  <input
                    type="radio"
                    name="publishMode"
                    value={mode}
                    checked={publishMode === mode}
                    onChange={() => setPublishMode(mode)}
                  />
                  <span>
                    <b>{mode === "published" ? t("publishNow") : t("submitReview")}</b>
                    <small>{mode === "published" ? t("publishNowHint") : t("submitReviewHint")}</small>
                  </span>
                </label>
              ))}
            </fieldset>
          </FormSection>

          {/* Asked here, next to the publication decision, because the person
              attaching the PDF is the person who knows the answer. It is a
              LIBRARY POLICY, enforced by /api/books/[slug]/download: the server
              refuses the file, it is not a hidden button. */}
          <FormSection title={t("access")} description={t("accessSub")}>
            <div className="af-fields">
              <Switch
                tone="success"
                checked={allowDownload}
                onChange={setAllowDownload}
                label={t("downloadPermission")}
                description={t("downloadPermissionHint")}
                offDescription={t("cannotDownload")}
              />
              {/* Only asked for when it applies — a restriction message on a
                  downloadable book has nowhere to appear. */}
              {!allowDownload && (
                <Field label={t("field.downloadReason")} hint={t("field.downloadReasonHint")}>
                  {(p) => (
                    <input
                      {...p}
                      value={downloadReason}
                      onChange={(e) => setDownloadReason(e.target.value)}
                      maxLength={200}
                      placeholder={t("field.downloadReasonPlaceholder")}
                    />
                  )}
                </Field>
              )}
            </div>
          </FormSection>

          {!wide && <div className="af-inline-aside">{aside}</div>}
        </div>

        <StickyActionBar
          status={
            error ? (
              /* In the bar, because Save is pressed from anywhere in the form. */
              <span role="alert" className="font-bold text-danger-text">{error}</span>
            ) : saveBlocked ? (
              <span className="font-bold text-danger-text">{t("statusBlocked")}</span>
            ) : overrideSatisfies ? (
              <span className="font-bold text-warning-text">{t("statusOverride")}</span>
            ) : (
              <span className="font-bold">
                {publishMode === "published" ? t("statusWillPublish") : t("statusWillQueue")}
              </span>
            )
          }
        >
          <Link href={EBOOKS_BASE_PATH} className={BTN_QUIET}>
            {t("cancel")}
          </Link>
          <button type="submit" disabled={busy || saveBlocked} className={BTN_PRIMARY}>
            {busy ? (
              <ButtonBusy label={busyLabel} />
            ) : (
              <>
                <Upload className="h-4 w-4" aria-hidden="true" />
                {submitLabel}
              </>
            )}
          </button>
        </StickyActionBar>
      </div>

      {wide && (
        <aside className="af-aside" aria-label={tf("aside")}>
          <div className="af-stick">{aside}</div>
        </aside>
      )}
    </form>
  );
}
