"use client";

import { useState, useRef } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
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
  LICENSE_OPTIONS,
} from "@/lib/book-utils";
import { formatFileSize } from "@/lib/admin/ebooks-shared";
import type { BookFileAccess } from "@/lib/books/access";
import type { AudienceReading, BookAudience } from "@/lib/books/audience";
import { EBOOKS_BASE_PATH } from "@/lib/admin/ebooks-url";
import TagInput from "@/components/ui/core/TagInput";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import BookSeoPanel from "@/components/admin/ebooks/BookSeoPanel";
import BookVerifyPanel from "@/components/admin/ebooks/BookVerifyPanel";
import SeoOverrideFields from "@/components/admin/seo/SeoOverrideFields";
import { SITE_URL } from "@/lib/seo/site";
import { getPdfPageCount, isPdfFile } from "@/lib/pdf-client-utils";
import {
  ImagePlus,
  UploadCloud,
  Save,
  BookOpen,
  AlertCircle,
  CheckCircle2,
  X,
  FileText,
  Download,
  Search,
  ShieldCheck,
  Lock,
  type LucideIcon,
} from "lucide-react";
import {
  FormShell,
  FormTabs,
  StickyActionBar,
  ContextPanel,
  ButtonBusy,
  UploadProgress,
  Field,
  UnsavedPill,
  BTN_PRIMARY,
  INPUT_CLASS,
  TEXTAREA_CLASS,
  INPUT_INVALID_CLASS,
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

type Initial = {
  id: string;
  slug: string;
  title: string;
  author: string;
  category: string;
  department: string;
  language: string;
  isbn: string;
  publisher: string;
  year: number;
  pages: number;
  summary: string;
  coverUrl: string | null;
  storageFolder: string | null;
  tags: string[];
  license?: string;
  seoTitle: string;
  seoDescription: string;
  ogImage: string;
  /**
   * Whether a PDF is attached — NOT its URL.
   *
   * This form is a client component, so every field here is serialised into
   * the page. `book_files.file_url` is a credential-free, permanent,
   * unlogged link to the PDF (lib/books/storage-url-exposure.test.ts), and
   * all three uses below only ever asked whether a file exists.
   */
  hasFile: boolean;
  fileSizeKb: number | null;
  fileFormat: string | null;
  /* Library policy (migration 0131). */
  fileAccess: BookFileAccess;
  downloadDisabledReason: string;
  /* Who the file is for (migration 0187). */
  audienceScope: AudienceReading;
  /* Editorial state, for the Review & Verify tab. */
  status: string;
  verifiedAt: string | null;
  verifierName: string | null;
  sourceAttribution: string;
};

type Phase = "idle" | "uploading-pdf" | "uploading-cover" | "saving";

type TabKey = "files" | "details" | "seo" | "review";

/** The fields this form refuses to save without — the same set `updateBook` requires. */
type RequiredField = "title" | "author" | "language" | "category" | "department";
type FieldErrors = Partial<Record<RequiredField, string>>;

/** Which tab holds each validated field, so a failed save can open it. */
const FIELD_TAB: Record<RequiredField, TabKey> = {
  title: "details",
  author: "details",
  language: "details",
  category: "details",
  department: "details",
};

/*
  Three tabs, replacing a single 800px column that stacked five cards.
  The form is not long because it asks a lot — it asks about twenty things — it
  was long because everything was open at once, so the Title field sat below two
  dropzones an editor had usually come to leave alone. Cover joins PDF rather
  than getting a fourth tab of its own: both are uploads, both are optional
  once set, and they are the two things you either replace together or not at
  all.
*/
const TABS: { key: TabKey; icon: LucideIcon }[] = [
  { key: "files", icon: FileText },
  { key: "details", icon: BookOpen },
  { key: "seo", icon: Search },
  { key: "review", icon: ShieldCheck },
];

function FileStatusRow({
  label,
  present,
  required,
  detail,
  words,
}: {
  label: string;
  present: boolean;
  required?: boolean;
  detail?: string;
  words: { present: string; required: string; optional: string };
}) {
  return (
    <li className="flex items-center gap-2">
      {present ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
      ) : (
        <AlertCircle
          className={`h-4 w-4 shrink-0 ${required ? "text-danger" : "text-warning"}`}
          aria-hidden="true"
        />
      )}
      <span className="text-text-body">{label}</span>
      <span className="ml-auto text-xs text-text-muted">
        {detail ?? (present ? words.present : required ? words.required : words.optional)}
      </span>
    </li>
  );
}

function activatePickerFromKeyboard(
  e: React.KeyboardEvent<HTMLDivElement>,
  openPicker: () => void,
) {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  openPicker();
}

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
  const coverZoneRef              = useRef<HTMLDivElement>(null);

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
        String(fd.get("seo_title") ?? initial.seoTitle) !== initial.seoTitle ||
        String(fd.get("seo_description") ?? initial.seoDescription) !== initial.seoDescription ||
        String(fd.get("og_image") ?? initial.ogImage) !== initial.ogImage,
    );
  }

  const saving = phase !== "idle";

  /*
    SearchableSelect writes its value to a hidden input, which fires no input
    event — so a category or department pick never reached handleFormInput.
    Its onChange carries the value instead.
  */
  const [departmentValue, setDepartmentValue] = useState(initial.department);
  function handleSelectChange(field: "category" | "department", value: string) {
    if (field === "category") setSeoState((prev) => ({ ...prev, category: value }));
    else setDepartmentValue(value);
    if (value.trim() && fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  function handleCoverChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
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

  async function handlePdfChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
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
    Context per tab. Files raises "is what a reader downloads actually there";
    Book Details raises "how will this read to someone who has not opened it".
    The SEO tab gets nothing — that tab already *is* the quality panel, and a
    summary of the summary is noise.
  */
  const context =
    activeTab === "seo" || activeTab === "review" ? null : activeTab === "files" ? (
      <ContextPanel title={t("context.fileStatus")} icon={FileText} hint={t("context.fileStatusHint")}>
        <ul className="space-y-1.5 text-[13px]">
          <FileStatusRow
            label={t("context.bookPdf")}
            words={{ present: t("fileRow.present"), required: t("fileRow.required"), optional: t("fileRow.optional") }}
            present={initial.hasFile || Boolean(pdfFile)}
            required
            detail={
              pdfFile
                ? `${formatFileSize(Math.round(pdfFile.size / 1024))} · ${t("fileRow.queued")}`
                : initial.fileSizeKb
                  ? formatFileSize(initial.fileSizeKb)
                  : undefined
            }
          />
          <FileStatusRow label={t("context.coverImage")} words={{ present: t("fileRow.present"), required: t("fileRow.required"), optional: t("fileRow.optional") }} present={preview !== null} detail={coverFile ? t("fileRow.queued") : undefined} />
        </ul>
        <p className="mt-3 border-t border-divider pt-3 text-xs leading-[1.6] text-text-muted">
          {t("context.replaceNote")}
        </p>
      </ContextPanel>
    ) : (
      <ContextPanel
        title={t("context.previewTitle")}
        icon={Search}
        hint={t("context.previewHint")}
      >
        <div className="rounded-lg border border-divider bg-bg-surface p-3">
          <p className="truncate text-[11px] text-success-text">
            {SITE_URL}/books/{initial.slug || "…"}
          </p>
          {/* 15px/1.5: Khmer titles are the norm in this collection, and a 13px
              preview of one previews nothing a reader will actually see. */}
          <p className="mt-0.5 line-clamp-2 text-[15px] font-medium leading-[1.5] text-info-text">
            {seoState.title.trim() || t("context.untitled")}
          </p>
          <p className="mt-1 line-clamp-3 text-[12.5px] leading-[1.6] text-text-body">
            {seoState.summary.trim() || t("context.noSummary")}
          </p>
        </div>
        <p className="mt-3 text-xs leading-[1.6] text-text-muted">
          {t("context.overrideNote")}
        </p>
      </ContextPanel>
    );

  return (
    <FormShell
      backHref={EBOOKS_BASE_PATH}
      backLabel={t("back")}
      title={pageTitle}
      description={pageDescription}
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
          tabs={TABS.map<FormTab<TabKey>>((tab) => ({
            key: tab.key,
            label: t(`tab.${tab.key}`),
            icon: tab.icon,
            // A failed save marks the tab holding the problem.
            state: (Object.keys(fieldErrors) as RequiredField[]).some((f) => FIELD_TAB[f] === tab.key)
              ? "error"
              : undefined,
          }))}
        />
      }
      context={context}
      actions={
        <StickyActionBar
          status={
            error ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-danger-text">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                {error}
              </span>
            ) : saving ? (
              <span className="text-text-muted">{phaseLabel[phase]}</span>
            ) : dirty ? (
              <UnsavedPill label={t("status.unsaved")} />
            ) : (
              <span className="text-text-muted">{t("status.live")}</span>
            )
          }
        >
          {/*
            One primary button, not a full-width gradient bar. Full width made
            Save the widest element on the page and put it at the very bottom of
            a 2,000px column, so it was both the loudest thing in the design and
            the hardest to reach. In the floating bar it is always one click away.
          */}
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
        tone="info"
        className="mb-6"
      />


      <div
        id="ebook-panel-files"
        role="tabpanel"
        aria-labelledby="ebook-tab-files"
        tabIndex={-1}
        hidden={activeTab !== "files"}
        className="space-y-5 focus:outline-none"
      >
        {/* ── PDF file card ── */}
        <div id="replace-pdf" className="scroll-mt-24 overflow-hidden rounded-xl border border-divider">
          <div className="flex items-center gap-3.5 border-b border-divider bg-paper/60 px-6 py-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-admin-accent-soft text-admin-accent" aria-hidden="true">
              <FileText className="h-[18px] w-[18px]" />
            </span>
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-bold text-text-heading">{t("pdf.title")}</h2>
              <p className="text-xs text-text-muted">{t("pdf.constraints")}</p>
            </div>
            {!pdfFile && (
              <span
                className={
                  initial.hasFile
                    ? "shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold border-success-line bg-success-soft text-success-text"
                    : "shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold border-danger-line bg-danger-soft text-danger-text"
                }
              >
                {initial.hasFile ? t("pdf.ready") : t("pdf.missing")}
              </span>
            )}
            {pdfFile && (
              <span
                className="shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold border-warning-line bg-warning-soft text-warning-text"
              >
                {t("pdf.newSelected")}
              </span>
            )}
          </div>

          <div className="p-6 space-y-3">
            {initial.hasFile && !pdfFile && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-divider bg-paper px-4 py-3">
                <div className="flex min-w-0 items-center gap-2 text-sm text-text-body">
                  <FileText className="h-4 w-4 shrink-0 text-text-muted" />
                  <span className="truncate">
                    {t("pdf.current", {
                      format: (initial.fileFormat ?? "pdf").toUpperCase(),
                      size: formatFileSize(initial.fileSizeKb),
                    })}
                  </span>
                </div>
                {/* The gated, audited staff route — not the raw storage
                    URL, which is a permanent uncredentialed link to the PDF
                    and would sit in this page's HTML for anyone who opened
                    devtools. This path re-checks books:write on every
                    request and writes an audit row. */}
                <a
                  href={`/api/admin/books/${initial.id}/file`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" /> {t("pdf.open")}
                </a>
              </div>
            )}

            <div
              role="button"
              tabIndex={saving ? -1 : 0}
              aria-label={pdfFile || initial.hasFile ? t("pdf.replaceAria") : t("pdf.uploadAria")}
              className="relative flex h-24 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-divider bg-paper px-4 text-center transition-all hover:border-brand hover:bg-bg-surface cursor-pointer"
              onClick={() => !saving && pdfInputRef.current?.click()}
              onKeyDown={(e) => activatePickerFromKeyboard(e, () => !saving && pdfInputRef.current?.click())}
            >
              <UploadCloud className="h-5 w-5 text-text-muted" />
              <p className="text-xs text-text-muted leading-tight">
                {pdfFile
                  ? t("pdf.selected", { name: pdfFile.name })
                  : initial.hasFile
                    ? t("pdf.clickReplace")
                    : t("pdf.clickUpload")}
              </p>
              <p className="max-w-sm text-[11px] leading-4 text-text-muted">
                {t("pdf.compressAdvice")}
              </p>
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf"
                aria-label={t("pdf.inputLabel")}
                disabled={saving}
                onChange={handlePdfChange}
                className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
              />
            </div>

            {pdfFile && (
              <button
                type="button"
                onClick={removePdf}
                disabled={saving}
                className="focus-field rounded text-xs font-semibold text-text-muted hover:text-danger disabled:opacity-50"
              >
                {t("pdf.cancel")}
              </button>
            )}
          </div>
        </div>

        {/* ── Reader access card ──────────────────────────────────────
            Sits with the file it governs. Changing it here is the same
            decision the upload form offers, persisted through the same
            column, and enforced by the same route — there is one setting,
            reachable from both places, not two. */}
        <div id="access" className="scroll-mt-24 overflow-hidden rounded-xl border border-divider">
          <div className="flex items-center gap-3.5 border-b border-divider bg-paper/60 px-6 py-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-admin-accent-soft text-admin-accent" aria-hidden="true">
              <Lock className="h-[18px] w-[18px]" />
            </span>
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-bold text-text-heading">{t("access.title")}</h2>
              <p className="text-xs text-text-muted">{t("access.sub")}</p>
            </div>
            {fileAccess !== "public" && (
              <span className="shrink-0 rounded-lg border border-warning-line bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning-text">
                {fileAccess === "catalogue_only" ? t("access.badgeCatalogue") : t("access.badgeReadOnline")}
              </span>
            )}
            {audience !== "public" && (
              <span className="shrink-0 rounded-lg border border-info-line bg-info-soft px-2.5 py-1 text-xs font-semibold text-info-text">
                {t("access.badgeMembers")}
              </span>
            )}
          </div>

          <div className="space-y-4 p-6">
            <div className="space-y-1.5">
              <label htmlFor="file-access" className="block text-xs font-bold text-text-heading">
                {t("access.fileAccess")}
              </label>
              <select
                id="file-access"
                value={fileAccess}
                onChange={(e) => setFileAccess(e.target.value as BookFileAccess)}
                disabled={saving}
                className={INPUT_CLASS}
              >
                <option value="public">{t("access.optPublic")}</option>
                <option value="read_online">{t("access.optReadOnline")}</option>
                <option value="catalogue_only">{t("access.optCatalogue")}</option>
              </select>
              <ul className="space-y-1 pt-1 text-[11px] leading-4 text-text-muted">
                {fileAccess === "public" && (
                  <>
                    <li>&#10003; {t("access.readOnline")}</li>
                    <li>&#10003; {t("access.publicDownload")}</li>
                  </>
                )}
                {fileAccess === "read_online" && (
                  <>
                    <li>&#10003; {t("access.readOnline")}</li>
                    <li>&#10007; {t("access.noDownload")}</li>
                    <li>&#10007; {t("access.noOffline")}</li>
                  </>
                )}
                {fileAccess === "catalogue_only" && (
                  <>
                    <li>&#10003; {t("access.catRecord")}</li>
                    <li>&#10007; {t("access.catNoReader")}</li>
                    <li>&#10007; {t("access.catNoAi")}</li>
                    <li className="pt-1 text-warning-text">{t("access.catWarn")}</li>
                  </>
                )}
              </ul>
            </div>

            {/* Who the file is for (0187). Shown while the switch is on, or
                when a book already carries an audience — so a restriction set
                earlier can always be lifted. Only "Everyone" is offered with
                the switch off; the server refuses anything else then too. */}
            {(institutionalAccess || initial.audienceScope !== "public") && (
              <div className="space-y-1.5">
                <label htmlFor="audience-scope" className="block text-xs font-bold text-text-heading">
                  {t("access.audience")}
                </label>
                <select
                  id="audience-scope"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as BookAudience)}
                  disabled={saving}
                  className={INPUT_CLASS}
                >
                  <option value="public">{t("access.audPublic")}</option>
                  {(institutionalAccess || initial.audienceScope === "ptec_members") && (
                    <option value="ptec_members">{t("access.audMembers")}</option>
                  )}
                  {(institutionalAccess || initial.audienceScope === "ptec_students") && (
                    <option value="ptec_students">{t("access.audStudents")}</option>
                  )}
                  {(institutionalAccess || initial.audienceScope === "ptec_staff") && (
                    <option value="ptec_staff">{t("access.audStaff")}</option>
                  )}
                  {initial.audienceScope === "unrecognised" && (
                    <option value="unrecognised" disabled>
                      {t("access.audUnrecognised")}
                    </option>
                  )}
                </select>
                {audience !== "public" && (
                  <ul className="space-y-1 pt-1 text-[11px] leading-4 text-text-muted">
                    {fileAccess === "catalogue_only" ? (
                      <li>&#10007; {t("access.audCatalogueWins")}</li>
                    ) : (
                      <li>&#10003; {t("access.audMembersRead")}</li>
                    )}
                    <li>&#10007; {t("access.audNoDownload")}</li>
                    <li>&#10007; {t("access.audNoAi")}</li>
                    <li>&#10003; {t("access.audRecordPublic")}</li>
                    <li className="pt-1 text-warning-text">{t("access.audWarn")}</li>
                  </ul>
                )}
                {!institutionalAccess && (
                  <p className="text-[11px] leading-4 text-text-muted">
                    {t("access.audSwitchOff")}
                  </p>
                )}
              </div>
            )}

            {fileAccess !== "public" && (
              <div className="space-y-1.5">
                <label htmlFor="download-reason" className="block text-xs font-bold text-text-heading">
                  {t("access.message")}
                </label>
                <input
                  id="download-reason"
                  value={downloadReason}
                  onChange={(e) => setDownloadReason(e.target.value)}
                  disabled={saving}
                  maxLength={200}
                  placeholder={t("access.messagePlaceholder")}
                  className={INPUT_CLASS}
                />
                <p className="text-[11px] leading-4 text-text-muted">
                  {t("access.messageHint")}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* ── Cover image card ── */}
        <div id="cover" className="scroll-mt-24 overflow-hidden rounded-xl border border-divider">
          <div className="flex items-center gap-3.5 border-b border-divider bg-paper/60 px-6 py-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-admin-accent-soft text-admin-accent" aria-hidden="true">
              <ImagePlus className="h-[18px] w-[18px]" />
            </span>
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-bold text-text-heading">{t("cover.title")}</h2>
              <p className="text-xs text-text-muted">{t("cover.constraints")}</p>
            </div>
            {preview && !coverFile && (
              <span
                className="shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold border-success-line bg-success-soft text-success-text"
              >
                {t("cover.current")}
              </span>
            )}
            {coverFile && (
              <span
                className="shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold border-warning-line bg-warning-soft text-warning-text"
              >
                {t("cover.newSelected")}
              </span>
            )}
          </div>

          <div className="p-6">
            <div className="flex items-start gap-4">
              {/* Preview */}
              {preview ? (
                <div className="relative h-36 w-24 shrink-0 overflow-hidden rounded-xl border border-divider shadow-md">
                  <Image
                    src={preview}
                    alt={t("cover.previewAlt")}
                    fill
                    sizes="96px"
                    className="object-cover"
                  />
                  <button
                    type="button"
                    onClick={removeCover}
                    disabled={saving}
                    title={t("cover.remove")}
                    aria-label={t("cover.remove")}
                    className="absolute right-1 top-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white transition-colors hover:bg-black/85 disabled:opacity-50"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <div className="flex h-36 w-24 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-divider bg-paper text-[11px] font-medium text-text-muted">
                  {t("cover.none")}
                </div>
              )}

              {/* Dropzone */}
              <div
                ref={coverZoneRef}
                role="button"
                tabIndex={saving ? -1 : 0}
                aria-label={preview ? t("cover.replaceAria") : t("cover.uploadAria")}
                className="relative flex h-36 flex-1 flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-divider bg-paper px-4 text-center transition-all hover:border-brand hover:bg-bg-surface cursor-pointer"
                onClick={() => !saving && fileInputRef.current?.click()}
                onKeyDown={(e) => activatePickerFromKeyboard(e, () => !saving && fileInputRef.current?.click())}
              >
                <ImagePlus className="h-6 w-6 text-text-muted" />
                <p className="text-xs text-text-muted leading-tight">
                  {preview
                    ? coverFile
                      ? t("cover.selected", { name: coverFile.name })
                      : t("cover.clickReplace")
                    : t("cover.clickSelect")}
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  aria-label={t("cover.inputLabel")}
                  disabled={saving}
                  onChange={handleCoverChange}
                  className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
      <div
        id="ebook-panel-details"
        role="tabpanel"
        aria-labelledby="ebook-tab-details"
        tabIndex={-1}
        hidden={activeTab !== "details"}
        className="space-y-5 focus:outline-none"
      >
        {/* ── Book details card ── */}
        <div className="overflow-hidden rounded-xl border border-divider">
          <div className="flex items-center gap-3.5 border-b border-divider bg-paper/60 px-6 py-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-admin-accent-soft text-admin-accent" aria-hidden="true">
              <BookOpen className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-text-heading">{t("details.title")}</h2>
              <p className="text-xs text-text-muted">{t("details.sub")}</p>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {/* Title — full width */}
            <Field label={t("details.fieldTitle")} required error={fieldErrors.title}>
              {(p) => (
                <input
                  {...p}
                  name="title"
                  defaultValue={initial.title}
                  placeholder={t("details.titlePlaceholder")}
                  disabled={saving}
                />
              )}
            </Field>

            <div className="grid gap-5 md:grid-cols-2">
              <Field label={t("details.author")} required error={fieldErrors.author}>
                {(p) => (
                  <input
                    {...p}
                    name="author"
                    defaultValue={initial.author}
                    placeholder={t("details.authorPlaceholder")}
                    disabled={saving}
                  />
                )}
              </Field>

              <Field label={t("details.language")} required error={fieldErrors.language}>
                {(p) => (
                  <input {...p} name="language" defaultValue={initial.language} disabled={saving} />
                )}
              </Field>

              <Field label={t("details.isbn")}>
                {(p) => <input {...p} name="isbn" defaultValue={initial.isbn} disabled={saving} />}
              </Field>

              <Field label={t("details.publisher")}>
                {(p) => (
                  <input {...p} name="publisher" defaultValue={initial.publisher} disabled={saving} />
                )}
              </Field>

              <Field label={t("details.license")}>
                {(p) => (
                  <select {...p} name="license" disabled={saving} defaultValue={initial.license ?? ""}>
                    {LICENSE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                )}
              </Field>

              {/* SearchableSelect is a composite (a button + listbox), so the
                  wrapper carries data-invalid for focusFirstInvalid, which
                  focuses the button inside it. */}
              <Field label={t("details.category")} required error={fieldErrors.category}>
                <div
                  data-invalid={fieldErrors.category ? "true" : undefined}
                  className={fieldErrors.category ? `rounded-lg ring-1 ${INPUT_INVALID_CLASS}` : undefined}
                >
                  <SearchableSelect
                    name="category"
                    required
                    options={categories}
                    defaultValue={initial.category}
                    disabled={saving}
                    ariaLabel={t("details.category")}
                    onChange={(v) => handleSelectChange("category", v)}
                  />
                </div>
              </Field>

              <Field label={t("details.department")} required error={fieldErrors.department}>
                <div
                  data-invalid={fieldErrors.department ? "true" : undefined}
                  className={fieldErrors.department ? `rounded-lg ring-1 ${INPUT_INVALID_CLASS}` : undefined}
                >
                  <SearchableSelect
                    name="department"
                    required
                    options={departments}
                    defaultValue={initial.department}
                    disabled={saving}
                    ariaLabel={t("details.department")}
                    onChange={(v) => handleSelectChange("department", v)}
                  />
                </div>
              </Field>

              <Field label={t("details.year")}>
                {(p) => (
                  <input
                    {...p}
                    name="year"
                    type="number"
                    min="1900"
                    max="2099"
                    defaultValue={initial.year}
                    disabled={saving}
                  />
                )}
              </Field>

              <Field
                label={t("details.pages")}
                labelSuffix={
                  isDetectingPages ? (
                    <span className="flex items-center gap-1 text-[11px] font-medium text-brand motion-safe:animate-pulse">
                      <span className="h-3 w-3 rounded-full border-[1.5px] border-brand border-t-transparent motion-safe:animate-spin" aria-hidden="true" />
                      {t("details.detecting")}
                    </span>
                  ) : detectedPages ? (
                    <span className="text-[11px] font-medium text-success-text">
                      ✓ {t("details.detected", { count: detectedPages })}
                    </span>
                  ) : null
                }
              >
                {(p) => (
                  <input
                    {...p}
                    ref={pagesInputRef}
                    name="pages"
                    type="number"
                    min="1"
                    defaultValue={initial.pages}
                    disabled={saving}
                  />
                )}
              </Field>
            </div>

            <Field label={t("details.summary")} hint={t("details.summaryHint")}>
              {(p) => (
                <textarea
                  {...p}
                  className={`${TEXTAREA_CLASS} resize-y`}
                  name="summary"
                  rows={4}
                  defaultValue={initial.summary}
                  disabled={saving}
                />
              )}
            </Field>

            <Field label={t("details.keywords")}>
              <TagInput name="tags" defaultTags={initial.tags} disabled={saving} placement="top" />
            </Field>
          </div>
        </div>
      </div>
      <div
        id="ebook-panel-seo"
        role="tabpanel"
        aria-labelledby="ebook-tab-seo"
        tabIndex={-1}
        hidden={activeTab !== "seo"}
        className="space-y-5 focus:outline-none"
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
        className="space-y-5 focus:outline-none"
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
