"use client";

import { useState, useRef } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/admin/kit";
import { updateBook } from "@/app/(admin)/admin/(protected)/books/actions";
import { replaceBookFile } from "@/app/actions/ebooks";
import {
  makeUid,
  bookFolder,
  bookCoverPath,
  bookPdfPath,
  bookFolderFromCoverUrl,
} from "@/lib/book-utils";
import { formatFileSize } from "@/lib/admin/ebooks-shared";
import type { BookFileAccess } from "@/lib/books/access";
import type { AudienceReading } from "@/lib/books/audience";
import { EBOOKS_BASE_PATH } from "@/lib/admin/ebooks-url";
import PdfField from "@/components/admin/books/form/PdfField";
import CoverField from "@/components/admin/books/form/CoverField";
import { formatBytes } from "@/components/admin/books/form/files";
import BookSeoPanel from "@/components/admin/ebooks/BookSeoPanel";
import BookVerifyPanel from "@/components/admin/ebooks/BookVerifyPanel";
import SeoOverrideFields from "@/components/admin/seo/SeoOverrideFields";
import { SITE_URL } from "@/lib/seo/site";
import { getPdfPageCount, isPdfFile } from "@/lib/pdf-client-utils";
import { ExternalLink, Save } from "lucide-react";
import {
  FormShell,
  FormTabs,
  StickyActionBar,
  FormSection,
  ButtonBusy,
  UploadProgress,
  UnsavedPill,
  BTN_PRIMARY,
  BTN_QUIET,
  BTN_SECONDARY,
  focusFirstInvalidAfterPaint,
  useDirtyGuard,
  type FormTab,
} from "@/components/admin/kit/form";
import {
  type UploadProgress as Transfer,
  uploadWithProgress,
} from "@/lib/upload-progress";
import { uploadChunked } from "@/lib/upload-chunked";
import { MAX_UPLOAD_BYTES } from "@/lib/uploads/state";
import AccessSection from "./AccessSection";
import DetailsSections from "./DetailsSections";
import EditAside from "./EditAside";
import type { FieldErrors, Initial, RequiredField, SelectField } from "./types";

type Phase = "idle" | "uploading-pdf" | "uploading-cover" | "saving";

type TabKey = "files" | "details" | "seo" | "review";

/** Which tab holds each validated field, so a failed save can open it. */
const FIELD_TAB: Record<RequiredField, TabKey> = {
  title: "details",
  author: "details",
  language: "details",
  category: "details",
  department: "details",
};

/* The cover sits with the PDF: both are uploads, and both are usually left
   alone once set. */
const TABS: TabKey[] = ["files", "details", "seo", "review"];

/**
 * Upload/save progress.
 *
 * This used to be a local `PhaseStepper` — a near-duplicate of the one in the
 * book upload form, differing only in tone and in whether the tick was an icon.
 * Both are now `components/admin/kit/form/UploadProgress.tsx`, which also
 * carries real byte progress: the `fetch` these steps used to run reported
 * nothing at all while a replacement PDF went out, so the panel could only
 * repeat the active step's label beside a spinner. `info` stays this form's
 * tone, because that is what the panel's own surface already is.
 */
const PHASE_STEP_IDS = [
  { id: "uploading-pdf", key: "uploadingPdf" },
  // The server's work on a replacement PDF — assembling, hashing, duplicate
  // check, transfer into storage — is its own step for the same reason it is on
  // the upload form: it can take minutes on a large book, and hiding it behind
  // a bar parked at 100% is what makes a working replacement look hung.
  { id: "finalizing", key: "finalizing" },
  { id: "uploading-cover", key: "uploadingCover" },
  { id: "saving", key: "saving" },
] as const;

/** Message key for the label under the bar, from the stage the server is actually in. */
function processingKeyFor(stage: Transfer["stage"] | undefined): "storing" | "saving" | "finalizing" | "other" {
  switch (stage) {
    case "storing":
    case "saving":
    case "finalizing":
      return stage;
    default:
      return "other";
  }
}

export default function EditForm({
  initial,
  departments,
  categories,
  institutionalAccess,
  pageTitle,
  pageDescription,
}: {
  initial: Initial;
  departments: string[];
  categories: string[];
  /** INSTITUTIONAL_ACCESS, resolved on the server: whether a members-only audience may be chosen. */
  institutionalAccess: boolean;
  /*
    The form owns FormShell rather than the route, because the context sidebar
    is a live view of this component's own state.
  */
  pageTitle: string;
  pageDescription: string;
}) {
  const router = useRouter();
  const toast  = useToast();
  const t      = useTranslations("adminEbooks.edit");
  const tu     = useTranslations("adminUpload.single");
  const tf     = useTranslations("adminForm");
  const [activeTab, setActiveTab] = useState<TabKey>("files");
  const [phase, setPhase]         = useState<Phase>("idle");
  /* Byte progress for whichever file is in flight, plus its name. */
  const [transfer, setTransfer]         = useState<Transfer | null>(null);
  const [transferName, setTransferName] = useState<string | null>(null);
  const [error, setError]         = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const formRef                   = useRef<HTMLFormElement>(null);
  const [preview, setPreview]     = useState<string | null>(initial.coverUrl ?? null);
  // Library policy (migration 0131). Both values are posted on every save, so
  // the switch is authoritative — see updateBook()'s note on an absent key.
  const [fileAccess, setFileAccess] = useState<BookFileAccess>(initial.fileAccess);
  const [downloadReason, setDownloadReason] = useState(initial.downloadDisabledReason);
  // Audience (0187). Posted ONLY when changed: an untouched value is left
  // exactly as stored, so a save with the switch off never trips the
  // server's refusal of a members-only audience.
  const [audience, setAudience] = useState<AudienceReading>(initial.audienceScope);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const fileInputRef              = useRef<HTMLInputElement>(null);

  const [pdfFile, setPdfFile]     = useState<File | null>(null);
  const pdfInputRef               = useRef<HTMLInputElement>(null);
  const pagesInputRef             = useRef<HTMLInputElement>(null);
  const [detectedPages, setDetectedPages] = useState<number | null>(null);
  const [isDetectingPages, setIsDetectingPages] = useState(false);

  // Live snapshot of the SEO-relevant fields for the quality panel. Read from
  // the form on every input so the panel + Google preview stay in sync without
  // converting every field to a controlled input.
  const [seoState, setSeoState] = useState({
    title: initial.title,
    summary: initial.summary,
    author: initial.author,
    language: initial.language,
    isbn: initial.isbn,
    publisher: initial.publisher,
    year: initial.year || null,
    pages: initial.pages || null,
    tags: initial.tags,
    category: initial.category,
    license: initial.license ?? "",
  });

  function handleFormInput(e: React.FormEvent<HTMLFormElement>) {
    const fd = new FormData(e.currentTarget);
    if (Object.keys(fieldErrors).length > 0) {
      const still = { ...fieldErrors };
      for (const key of Object.keys(still) as RequiredField[]) {
        if (String(fd.get(key) ?? "").trim()) delete still[key];
      }
      if (Object.keys(still).length !== Object.keys(fieldErrors).length) setFieldErrors(still);
    }
    const num = (v: FormDataEntryValue | null) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    setSeoState({
      title: String(fd.get("title") ?? ""),
      summary: String(fd.get("summary") ?? ""),
      author: String(fd.get("author") ?? ""),
      language: String(fd.get("language") ?? ""),
      isbn: String(fd.get("isbn") ?? ""),
      publisher: String(fd.get("publisher") ?? ""),
      year: num(fd.get("year")),
      pages: num(fd.get("pages")),
      tags: fd.getAll("tags").map(String).filter(Boolean),
      category: String(fd.get("category") ?? ""),
      license: String(fd.get("license") ?? ""),
    });
    setExtraDirty(
        (fd.get("yearConfirmed") === "1") !== initial.yearConfirmed ||
        String(fd.get("seo_title") ?? initial.seoTitle) !== initial.seoTitle ||
        String(fd.get("seo_description") ?? initial.seoDescription) !== initial.seoDescription ||
        String(fd.get("og_image") ?? initial.ogImage) !== initial.ogImage,
    );
  }

  const saving = phase !== "idle";

  /*
    SearchableSelect writes its value to a hidden input, which fires no input
    event — so a pick from a list never reaches handleFormInput.
    Its onChange carries the value instead.
  */
  const [departmentValue, setDepartmentValue] = useState(initial.department);
  function handleSelectChange(field: SelectField, value: string) {
    if (field === "department") setDepartmentValue(value);
    else setSeoState((prev) => ({ ...prev, [field]: value }));
    if (field !== "license" && value.trim() && fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  function handleCoverPick(file: File | null) {
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/avif"];
    if (!allowed.includes(file.type)) { setError(t("err.coverType")); return; }
    if (file.size > 5 * 1024 * 1024)  { setError(t("err.coverSize")); return; }
    setError(null);
    setCoverFile(file);
    setPreview(URL.createObjectURL(file));
  }

  function removeCover() {
    setCoverFile(null);
    setPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handlePdfPick(file: File | null) {
    if (!file) return;
    if (!isPdfFile(file)) { setError(t("err.pdfOnly")); return; }
    // MAX_UPLOAD_BYTES, not 100 * 1024 * 1024: storage refuses exactly 100 MiB.
    if (file.size > MAX_UPLOAD_BYTES)   { setError(t("err.pdfTooLarge")); return; }
    setError(null);
    setPdfFile(file);

    // Auto-detect page count from the replacement PDF.
    setDetectedPages(null);
    setIsDetectingPages(true);
    try {
      const count = await getPdfPageCount(file);
      if (count && count > 0 && pagesInputRef.current) {
        pagesInputRef.current.value = String(count);
        setDetectedPages(count);
      }
    } catch (err) {
      console.warn("[EditForm] Could not detect pages:", err);
    } finally {
      setIsDetectingPages(false);
    }
  }

  function removePdf() {
    setPdfFile(null);
    if (pdfInputRef.current) pdfInputRef.current.value = "";
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const form     = e.currentTarget;
    const formData = new FormData(form);

    /*
      Check the fields updateBook() requires BEFORE anything is uploaded. The
      form is noValidate (FormShell), so without this a blank author or
      category went all the way through a PDF upload and came back as one
      server banner naming no field — and a blanked title was silently put
      back to the old one. Every problem is reported at once, the tab holding
      the first one opens, and the cursor lands in it.
    */
    const messages: Record<RequiredField, string> = {
      title: t("err.titleRequired"),
      author: t("err.authorRequired"),
      language: t("err.languageRequired"),
      category: t("err.categoryRequired"),
      department: t("err.departmentRequired"),
    };
    const missing: FieldErrors = {};
    for (const key of Object.keys(messages) as RequiredField[]) {
      if (!String(formData.get(key) ?? "").trim()) missing[key] = messages[key];
    }
    const missingKeys = Object.keys(missing) as RequiredField[];
    setFieldErrors(missing);
    if (missingKeys.length > 0) {
      setError(t("err.fixFields", { count: missingKeys.length }));
      setActiveTab(FIELD_TAB[missingKeys[0]]);
      focusFirstInvalidAfterPaint(() => formRef.current);
      return;
    }

    const title    = String(formData.get("title")).trim();

    /*
      Where this book's files go. In priority order:

        1. `storage_folder` — recorded at upload (migration 0128). Authoritative.
        2. the folder recovered from the existing cover URL — for rows written
           before that column existed and not covered by its backfill.
        3. a fresh folder — a genuinely new location for a book that has none.

      Steps 1 and 2 both survive a title edit, which is the whole point: the
      folder name is a fact about what was written to disk, and the uid in it is
      random, so recomputing it from the CURRENT title would name a directory
      that does not exist. Before this, a book with no cover took branch 3 on
      every PDF replacement and scattered its files across new folders.
    */
    const resolveFolder = () =>
      initial.storageFolder ||
      bookFolderFromCoverUrl(initial.coverUrl) ||
      bookFolder(initial.category, title, makeUid());

    try {
      if (pdfFile) {
        setPhase("uploading-pdf");
        const folder = resolveFolder();
        const path = bookPdfPath(folder);

        setTransferName(pdfFile.name);
        setTransfer(null);
        const data = await uploadChunked<{ url: string; contentHash?: string }>(
          "/api/admin/upload/chunk",
          pdfFile,
          path,
          {
            onProgress: setTransfer,
            fallbackError: (status) => t("err.pdfUploadFailed", { status }),
            extraFields: {
              target: "private",
              excludeType: "book",
              excludeId: initial.id,
            },
          },
        );

        const replaceResult = await replaceBookFile(initial.id, {
          fileUrl: data.url,
          fileSizeKb: Math.round(pdfFile.size / 1024),
          contentHash: data.contentHash ?? null,
        });
        if (!replaceResult.success) throw new Error(replaceResult.error ?? t("err.replaceFailed"));
        removePdf();
      }

      let newCoverUrl: string | null = null;

      if (coverFile) {
        setPhase("uploading-cover");
        const folder = resolveFolder();
        const path = bookCoverPath(folder, coverFile.name);

        const coverPayload = new FormData();
        coverPayload.set("file", coverFile);
        coverPayload.set("key", path);
        coverPayload.set("target", "public");

        setTransferName(coverFile.name);
        setTransfer(null);
        const { url } = await uploadWithProgress<{ url: string }>(
          "/api/admin/upload",
          coverPayload,
          {
            onProgress: setTransfer,
            fallbackError: (status) => t("err.coverUploadFailed", { status }),
          },
        );
        newCoverUrl = url;
      }

      if (newCoverUrl)           formData.set("coverUrl", newCoverUrl);
      else if (preview === null) formData.set("coverUrl", "__remove__");

      setPhase("saving");
      setTransfer(null);
      setTransferName(null);
      formData.set("fileAccess", fileAccess);
      // Posted either way: an unticked box is absent from FormData, and an
      // absent key means "unchanged" to updateBook().
      formData.set("yearConfirmed", formData.get("yearConfirmed") === "1" ? "1" : "0");
      if (audience !== initial.audienceScope && audience !== "unrecognised") {
        formData.set("audienceScope", audience);
      }
      formData.set(
        "downloadDisabledReason",
        fileAccess === "public" ? "" : downloadReason.trim(),
      );
      const result = await updateBook(initial.id, formData);
      if ("error" in result && result.error) {
        setPhase("idle");
        setError(result.error);
        toast.error(result.error);
        return;
      }
      setPhase("idle");
      setTransfer(null);
      setTransferName(null);
      setCoverFile(null);
      setExtraDirty(false);
      toast.success(t("toastUpdated"));
      router.refresh();
    } catch (err) {
      setPhase("idle");
      setTransfer(null);
      setTransferName(null);
      const msg = err instanceof Error ? err.message : t("err.updateFailed");
      setError(msg);
      toast.error(msg);
    }
  }

  const phaseLabel: Record<Phase, string> = {
    "idle":            t("button.save"),
    "uploading-pdf":   t("button.uploadingPdf"),
    "uploading-cover": t("button.uploadingCover"),
    "saving":          t("button.saving"),
  };

  /*
    The metadata-quality checklist reads a books *row*, so the live form state
    is reshaped into one. Fields the form does not expose (source_attribution)
    come from the loaded record unchanged.
  */
  const qualityRow: Record<string, unknown> = {
    title: seoState.title,
    authors: { name: seoState.author },
    language: seoState.language,
    published_at: seoState.year ? String(seoState.year) : "",
    description: seoState.summary,
    license: seoState.license,
    cover_url: preview ?? "",
    source_attribution: initial.sourceAttribution,
    category_id: seoState.category,
    isbn: seoState.isbn,
    pages: seoState.pages,
    tags: seoState.tags,
  };

  /*
    Verification stamps the *saved* row, so the panel has to know whether the
    form is ahead of it. This form has no general dirty tracking (it saves on
    submit and nothing else depends on it), so the flag is derived from the
    same live snapshot the checklist uses, plus any queued upload.
  */
  const verifyDirty =
    Boolean(pdfFile) ||
    Boolean(coverFile) ||
    seoState.title !== initial.title ||
    seoState.author !== initial.author ||
    seoState.summary !== initial.summary ||
    seoState.language !== initial.language ||
    seoState.isbn !== initial.isbn ||
    seoState.publisher !== initial.publisher ||
    seoState.category !== initial.category ||
    seoState.license !== (initial.license ?? "") ||
    (seoState.year ?? 0) !== (initial.year || 0) ||
    (seoState.pages ?? 0) !== (initial.pages || 0) ||
    seoState.tags.join("\u0000") !== initial.tags.join("\u0000");

  /*
    Unsaved work, for the leave-page guard. The verify flag above plus what
    does not bear on verification but is still lost on close: the access
    policy, the audience, the reader message, a removed cover, and the
    fields the quality snapshot does not track (department, SEO overrides —
    read straight from the form). This form can be holding a 100 MB PDF the
    editor picked minutes ago; closing the tab used to drop it without a word.
  */
  const [extraDirty, setExtraDirty] = useState(false);
  const dirty =
    verifyDirty ||
    extraDirty ||
    fileAccess !== initial.fileAccess ||
    audience !== initial.audienceScope ||
    downloadReason !== initial.downloadDisabledReason ||
    departmentValue !== initial.department ||
    (preview === null && initial.coverUrl !== null);
  useDirtyGuard(dirty || saving);

  /*
    Beside the files and the fields: the book as it stands. The SEO and the
    review tab are such a summary already, so they get none.
  */
  const languageName = seoState.language === "Khmer" || seoState.language === "English"
    ? tf(`language.${seoState.language}`)
    : seoState.language;
  const pdfDetail = pdfFile
    ? formatBytes(pdfFile.size)
    : !initial.hasFile
      ? t("pdf.missing")
      : initial.fileSizeKb
        ? formatFileSize(initial.fileSizeKb)
        : t("pdf.ready");
  const context =
    activeTab === "files" || activeTab === "details" ? (
      <EditAside
        book={{
          cover: preview,
          title: seoState.title.trim(),
          author: seoState.author.trim(),
          category: seoState.category,
          facts: [
            seoState.year ?? "",
            languageName,
            /* 1 is what an unknown page count was imported as. */
            (seoState.pages ?? 0) > 1 ? tu("pageCount", { count: seoState.pages ?? 0 }) : "",
          ].filter(Boolean).join(" · "),
        }}
        status={initial.status}
        verified={Boolean(initial.verifiedAt)}
        pdf={{ present: initial.hasFile || Boolean(pdfFile), detail: pdfDetail }}
        search={activeTab === "details" ? { slug: initial.slug, summary: seoState.summary.trim() } : undefined}
      />
    ) : null;

  return (
    <FormShell
      backHref={EBOOKS_BASE_PATH}
      backLabel={t("back")}
      title={pageTitle}
      description={pageDescription}
      headerActions={
        initial.status === "published" && initial.slug ? (
          <a href={`/books/${initial.slug}`} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {t("viewOnSite")}
          </a>
        ) : undefined
      }
      contentKey={activeTab}
      onSubmit={handleSubmit}
      onFormChange={handleFormInput}
      formRef={formRef}
      tabs={
        <FormTabs
          idPrefix="ebook"
          ariaLabel={t("tabsAria")}
          active={activeTab}
          onChange={setActiveTab}
          tabs={TABS.map<FormTab<TabKey>>((key) => {
            // A failed save marks the tab holding the problem.
            const failed = (Object.keys(fieldErrors) as RequiredField[]).some((f) => FIELD_TAB[f] === key);
            return {
              key,
              label: t(`tab.${key}`),
              state: failed ? "error" : undefined,
              stateLabel: failed ? t("tabHasErrors") : undefined,
            };
          })}
        />
      }
      context={context}
      actions={
        <StickyActionBar
          status={
            error ? (
              <span role="alert" className="font-bold text-danger-text">{error}</span>
            ) : saving ? (
              <span>{phaseLabel[phase]}</span>
            ) : dirty ? (
              <UnsavedPill label={t("status.unsaved")} />
            ) : (
              <span>{t("status.live")}</span>
            )
          }
        >
          <Link href={EBOOKS_BASE_PATH} className={BTN_QUIET}>
            {t("cancel")}
          </Link>
          <button type="submit" disabled={saving} className={BTN_PRIMARY}>
            {saving ? (
              <ButtonBusy label={phaseLabel[phase]} />
            ) : (
              <>
                <Save className="h-4 w-4" aria-hidden="true" />
                {t("button.save")}
              </>
            )}
          </button>
        </StickyActionBar>
      }
    >
      {/* Upload progress stays above the panels: it is about the whole save,
          not the section that happens to be open. */}
      <UploadProgress
        steps={PHASE_STEP_IDS.map((step) => ({ id: step.id, label: t(`step.${step.key}`) }))}
        currentId={
          phase === "idle"
            ? null
            : phase === "uploading-pdf" && transfer && transfer.stage !== "sending"
              ? "finalizing"
              : phase
        }
        transfer={transfer}
        fileName={transferName}
        processingLabel={t(`processing.${processingKeyFor(transfer?.stage)}`)}
        transferredLabel={(done, total) => tu("progress.transferred", { done, total })}
        announceLabel={(current, total, label) => tu("progress.step", { current, total, label })}
        className="mb-6"
      />

      <div
        id="ebook-panel-files"
        role="tabpanel"
        aria-labelledby="ebook-tab-files"
        tabIndex={-1}
        hidden={activeTab !== "files"}
        className="focus:outline-none"
      >
        <FormSection title={t("files.title")} description={t("files.sub")}>
          <div className="af-rows">
            <div id="replace-pdf" className="scroll-mt-24">
              <PdfField
                id="book-pdf"
                inputRef={pdfInputRef}
                file={pdfFile ? pdfFile.name : initial.hasFile ? t("pdf.storedName") : null}
                detail={
                  pdfFile
                    ? `${t("pdf.queued")} · ${formatBytes(pdfFile.size)}`
                    : [
                        t("pdf.ready"),
                        (initial.fileFormat ?? "pdf").toUpperCase(),
                        initial.fileSizeKb ? formatFileSize(initial.fileSizeKb) : "",
                      ].filter(Boolean).join(" · ")
                }
                /* The gated, audited staff route — not the raw storage URL,
                   which is a permanent uncredentialed link to the PDF and would
                   sit in this page's HTML for anyone who opened devtools. This
                   path re-checks books:write on every request and writes an
                   audit row. */
                openHref={initial.hasFile && !pdfFile ? `/api/admin/books/${initial.id}/file` : undefined}
                limit={formatBytes(MAX_UPLOAD_BYTES)}
                busy={saving}
                onPick={(file) => void handlePdfPick(file)}
                onCancel={pdfFile ? removePdf : undefined}
                cancelLabel={t("pdf.cancel")}
              />
            </div>
            <div id="cover" className="scroll-mt-24">
              <CoverField
                id="book-cover"
                inputRef={fileInputRef}
                src={preview}
                detail={coverFile && t("coverQueued", { name: coverFile.name })}
                busy={saving}
                onPick={handleCoverPick}
                onRemove={removeCover}
              />
            </div>
          </div>
        </FormSection>

        <AccessSection
          fileAccess={fileAccess}
          onFileAccess={setFileAccess}
          audience={audience}
          onAudience={setAudience}
          storedAudience={initial.audienceScope}
          institutionalAccess={institutionalAccess}
          reason={downloadReason}
          onReason={setDownloadReason}
          disabled={saving}
        />
      </div>
      <div
        id="ebook-panel-details"
        role="tabpanel"
        aria-labelledby="ebook-tab-details"
        tabIndex={-1}
        hidden={activeTab !== "details"}
        className="focus:outline-none"
      >
        <DetailsSections
          initial={initial}
          categories={categories}
          departments={departments}
          errors={fieldErrors}
          disabled={saving}
          onSelect={handleSelectChange}
          pagesRef={pagesInputRef}
          detecting={isDetectingPages}
          detectedPages={detectedPages}
        />
      </div>
      <div
        id="ebook-panel-seo"
        role="tabpanel"
        aria-labelledby="ebook-tab-seo"
        tabIndex={-1}
        hidden={activeTab !== "seo"}
        className="focus:outline-none"
      >
        {/* ── SEO & metadata quality ── */}
        <BookSeoPanel
          slug={initial.slug}
          fields={{ ...seoState, coverPresent: preview !== null }}
        />

        {/* ── SEO overrides (optional; blank = auto-generate) ── */}
        <SeoOverrideFields
          routePrefix="/books"
          slug={initial.slug}
          siteUrl={SITE_URL}
          defaultSeoTitle={initial.seoTitle}
          defaultSeoDescription={initial.seoDescription}
          defaultOgImage={initial.ogImage}
          fallbackTitle={seoState.title}
          fallbackDescription={seoState.summary}
          fallbackImage={preview}
          disabled={saving}
        />
      </div>
      <div
        id="ebook-panel-review"
        role="tabpanel"
        aria-labelledby="ebook-tab-review"
        tabIndex={-1}
        hidden={activeTab !== "review"}
        className="focus:outline-none"
      >
        <BookVerifyPanel
          bookId={initial.id}
          row={qualityRow}
          status={initial.status}
          verifiedAt={initial.verifiedAt}
          verifierName={initial.verifierName}
          dirty={verifyDirty}
          onNavigate={setActiveTab}
        />
      </div>
    </FormShell>
  );
}
