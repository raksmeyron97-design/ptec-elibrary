"use client";

import { useState, useRef } from "react";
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
  BTN_PRIMARY,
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

// `focus-field` (app/globals.css) supplies the shared keyboard-weighted
// focus state. It replaces a hardcoded #4f46e5 indigo that was neither a
// PTEC token nor the colour any other form in the panel focused with.
const INPUT_CLASS =
  "focus-field h-11 w-full rounded-xl border border-divider bg-bg-surface px-4 text-sm " +
  "disabled:bg-paper disabled:opacity-60 placeholder:text-text-muted/60 text-text-body";

const SELECT_CLASS =
  "focus-field h-11 w-full rounded-xl border border-divider bg-bg-surface px-4 text-sm " +
  "disabled:opacity-60 text-text-body";

type TabKey = "files" | "details" | "seo" | "review";

/*
  Three tabs, replacing a single 800px column that stacked five cards.
  The form is not long because it asks a lot — it asks about twenty things — it
  was long because everything was open at once, so the Title field sat below two
  dropzones an editor had usually come to leave alone. Cover joins PDF rather
  than getting a fourth tab of its own: both are uploads, both are optional
  once set, and they are the two things you either replace together or not at
  all.
*/
const TABS: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: "files", label: "Files", icon: FileText },
  { key: "details", label: "Book Details", icon: BookOpen },
  { key: "seo", label: "SEO & Metadata Quality", icon: Search },
  { key: "review", label: "Review & Verify", icon: ShieldCheck },
];

function FileStatusRow({
  label,
  present,
  required,
  detail,
}: {
  label: string;
  present: boolean;
  required?: boolean;
  detail?: string;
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
        {detail ?? (present ? "Present" : required ? "Required" : "Optional")}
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

function FieldLabel({
  children,
  required,
}: {
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    /*
      Sentence case, not the uppercase micro-caps this form shipped with. The
      admin form standard calls that style legacy for a reason: "TITLE" and
      "AUTHOR" at 11px with widened tracking read as decoration rather than as
      the name of the box under them, and uppercase destroys the word shapes a
      reader scans a form by.
    */
    <span className="mb-1.5 block text-sm font-medium text-text-body">
      {children}
      {required && (
        <span className="ms-0.5 font-normal text-danger" aria-hidden="true">*</span>
      )}
    </span>
  );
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
const PHASE_STEPS = [
  { id: "uploading-pdf", label: "Uploading PDF" },
  // The server's work on a replacement PDF — assembling, hashing, duplicate
  // check, transfer into storage — is its own step for the same reason it is on
  // the upload form: it can take minutes on a large book, and hiding it behind
  // a bar parked at 100% is what makes a working replacement look hung.
  { id: "finalizing", label: "Finalizing file" },
  { id: "uploading-cover", label: "Uploading cover" },
  { id: "saving", label: "Saving record" },
] as const;

/** Label under the bar, taken from the stage the server is actually in. */
function processingLabelFor(stage: Transfer["stage"] | undefined): string {
  switch (stage) {
    case "storing":
      return "Storing the file…";
    case "saving":
      return "Saving the record…";
    case "finalizing":
      return "Checking the file…";
    default:
      return "Processing on the server…";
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
  const [activeTab, setActiveTab] = useState<TabKey>("files");
  const [phase, setPhase]         = useState<Phase>("idle");
  /* Byte progress for whichever file is in flight, plus its name. */
  const [transfer, setTransfer]         = useState<Transfer | null>(null);
  const [transferName, setTransferName] = useState<string | null>(null);
  const [error, setError]         = useState<string | null>(null);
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
  }

  const saving = phase !== "idle";

  function handleCoverChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/avif"];
    if (!allowed.includes(file.type)) { setError("Cover must be JPEG, PNG, WebP, or AVIF"); return; }
    if (file.size > 5 * 1024 * 1024)  { setError("Cover image must be under 5 MB"); return; }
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
    if (!isPdfFile(file)) { setError("File must be a PDF"); return; }
    // MAX_UPLOAD_BYTES, not 100 * 1024 * 1024: storage refuses exactly 100 MiB.
    if (file.size > MAX_UPLOAD_BYTES)   { setError("PDF must be under 100 MB"); return; }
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
    setError(null);

    const form     = e.currentTarget;
    const formData = new FormData(form);
    const title    = (formData.get("title") as string)?.trim() || initial.title;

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
            fallbackError: (status) => `PDF upload failed (${status})`,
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
        if (!replaceResult.success) throw new Error(replaceResult.error ?? "Failed to save the new PDF");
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
            fallbackError: (status) => `Cover upload failed (${status})`,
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
      toast.success("Book updated successfully");
      router.refresh();
    } catch (err) {
      setPhase("idle");
      setTransfer(null);
      setTransferName(null);
      const msg = err instanceof Error ? err.message : "Update failed";
      setError(msg);
      toast.error(msg);
    }
  }

  const phaseLabel: Record<Phase, string> = {
    "idle":            "Save changes",
    "uploading-pdf":   "Uploading PDF…",
    "uploading-cover": "Uploading cover…",
    "saving":          "Saving…",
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
    Context per tab. Files raises "is what a reader downloads actually there";
    Book Details raises "how will this read to someone who has not opened it".
    The SEO tab gets nothing — that tab already *is* the quality panel, and a
    summary of the summary is noise.
  */
  const context =
    activeTab === "seo" || activeTab === "review" ? null : activeTab === "files" ? (
      <ContextPanel title="File status" icon={FileText} hint="What a reader can open, and what the listing shows.">
        <ul className="space-y-1.5 text-[13px]">
          <FileStatusRow
            label="Book PDF"
            present={initial.hasFile || Boolean(pdfFile)}
            required
            detail={
              pdfFile
                ? `${formatFileSize(Math.round(pdfFile.size / 1024))} · queued`
                : initial.fileSizeKb
                  ? formatFileSize(initial.fileSizeKb)
                  : undefined
            }
          />
          <FileStatusRow label="Cover image" present={preview !== null} detail={coverFile ? "queued" : undefined} />
        </ul>
        <p className="mt-3 border-t border-divider pt-3 text-xs leading-[1.6] text-text-muted">
          Replacing a file takes effect when you save. Nothing is overwritten until then.
        </p>
      </ContextPanel>
    ) : (
      <ContextPanel
        title="Search result preview"
        icon={Search}
        hint="Roughly how this book appears in Google and on shared links."
      >
        <div className="rounded-lg border border-divider bg-bg-surface p-3">
          <p className="truncate text-[11px] text-success-text">
            {SITE_URL}/books/{initial.slug || "…"}
          </p>
          {/* 15px/1.5: Khmer titles are the norm in this collection, and a 13px
              preview of one previews nothing a reader will actually see. */}
          <p className="mt-0.5 line-clamp-2 text-[15px] font-medium leading-[1.5] text-info-text">
            {seoState.title.trim() || "Untitled book"}
          </p>
          <p className="mt-1 line-clamp-3 text-[12.5px] leading-[1.6] text-text-body">
            {seoState.summary.trim() ||
              "No summary yet — search engines will invent a snippet from the page."}
          </p>
        </div>
        <p className="mt-3 text-xs leading-[1.6] text-text-muted">
          Override the title and description on the SEO tab if the automatic
          version is not what you want.
        </p>
      </ContextPanel>
    );

  return (
    <FormShell
      backHref={EBOOKS_BASE_PATH}
      backLabel="Back to e-books"
      title={pageTitle}
      description={pageDescription}
      contentKey={activeTab}
      onSubmit={handleSubmit}
      onFormChange={handleFormInput}
      tabs={
        <FormTabs
          idPrefix="ebook"
          ariaLabel="E-book form sections"
          active={activeTab}
          onChange={setActiveTab}
          tabs={TABS.map<FormTab<TabKey>>((tab) => ({
            key: tab.key,
            label: tab.label,
            icon: tab.icon,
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
            ) : (
              <span className="text-text-muted">Changes are saved to the live record.</span>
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
                Save changes
              </>
            )}
          </button>
        </StickyActionBar>
      }
    >
      {/* Upload progress stays above the panels: it is about the whole save,
          not the section that happens to be open. */}
      <UploadProgress
        steps={PHASE_STEPS}
        currentId={
          phase === "idle"
            ? null
            : phase === "uploading-pdf" && transfer && transfer.stage !== "sending"
              ? "finalizing"
              : phase
        }
        transfer={transfer}
        fileName={transferName}
        processingLabel={processingLabelFor(transfer?.stage)}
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
              <h2 className="text-sm font-bold text-text-heading">PDF File</h2>
              <p className="text-xs text-text-muted">PDF only · max 100 MB · recommended under 25 MB</p>
            </div>
            {!pdfFile && (
              <span
                className={
                  initial.hasFile
                    ? "shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold border-success-line bg-success-soft text-success-text"
                    : "shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold border-danger-line bg-danger-soft text-danger-text"
                }
              >
                {initial.hasFile ? "PDF ready" : "Missing PDF"}
              </span>
            )}
            {pdfFile && (
              <span
                className="shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold border-warning-line bg-warning-soft text-warning-text"
              >
                New PDF selected
              </span>
            )}
          </div>

          <div className="p-6 space-y-3">
            {initial.hasFile && !pdfFile && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-divider bg-paper px-4 py-3">
                <div className="flex min-w-0 items-center gap-2 text-sm text-text-body">
                  <FileText className="h-4 w-4 shrink-0 text-text-muted" />
                  <span className="truncate">Current file · {(initial.fileFormat ?? "pdf").toUpperCase()} · {formatFileSize(initial.fileSizeKb)}</span>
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
                  <Download className="h-3.5 w-3.5" /> Open
                </a>
              </div>
            )}

            <div
              role="button"
              tabIndex={saving ? -1 : 0}
              aria-label={pdfFile ? "Replace PDF file" : initial.hasFile ? "Replace PDF file" : "Upload PDF file"}
              className="relative flex h-24 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-divider bg-paper px-4 text-center transition-all hover:border-brand hover:bg-bg-surface cursor-pointer"
              onClick={() => !saving && pdfInputRef.current?.click()}
              onKeyDown={(e) => activatePickerFromKeyboard(e, () => !saving && pdfInputRef.current?.click())}
            >
              <UploadCloud className="h-5 w-5 text-text-muted" />
              <p className="text-xs text-text-muted leading-tight">
                {pdfFile ? `Selected: ${pdfFile.name}` : initial.hasFile ? "Click to replace PDF" : "Click to upload PDF"}
              </p>
              <p className="max-w-sm text-[11px] leading-4 text-text-muted">
                Compress scanned PDFs before uploading so the online reader stays fast.
              </p>
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf"
                aria-label="PDF file"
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
                Cancel PDF replacement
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
              <h2 className="text-sm font-bold text-text-heading">Reader access</h2>
              <p className="text-xs text-text-muted">
                What the library hands out for this title. The catalogue record stays public either way.
              </p>
            </div>
            {fileAccess !== "public" && (
              <span className="shrink-0 rounded-lg border border-warning-line bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning-text">
                {fileAccess === "catalogue_only" ? "Catalogue record only" : "Read online only"}
              </span>
            )}
            {audience !== "public" && (
              <span className="shrink-0 rounded-lg border border-info-line bg-info-soft px-2.5 py-1 text-xs font-semibold text-info-text">
                Members only
              </span>
            )}
          </div>

          <div className="space-y-4 p-6">
            <div className="space-y-1.5">
              <label htmlFor="file-access" className="block text-xs font-bold text-text-heading">
                File access
              </label>
              <select
                id="file-access"
                value={fileAccess}
                onChange={(e) => setFileAccess(e.target.value as BookFileAccess)}
                disabled={saving}
                className={INPUT_CLASS}
              >
                <option value="public">Public &mdash; read online and download</option>
                <option value="read_online">Read online only &mdash; no download</option>
                <option value="catalogue_only">Catalogue record only &mdash; no file at all</option>
              </select>
              <ul className="space-y-1 pt-1 text-[11px] leading-4 text-text-muted">
                {fileAccess === "public" && (
                  <>
                    <li>&#10003; Read online</li>
                    <li>&#10003; Download PDF, save offline, harvestable by Google Scholar</li>
                  </>
                )}
                {fileAccess === "read_online" && (
                  <>
                    <li>&#10003; Read online</li>
                    <li>&#10007; Download PDF &mdash; the server refuses the file, not just the button</li>
                    <li>&#10007; Save offline, and no file pointer for Scholar or OAI-PMH</li>
                  </>
                )}
                {fileAccess === "catalogue_only" && (
                  <>
                    <li>&#10003; The catalogue record stays public, indexed and searchable by title</li>
                    <li>&#10007; No reader, no download, no offline save</li>
                    <li>&#10007; The text is not quoted by search or used to answer AI questions</li>
                    <li className="pt-1 text-warning-text">
                      Copies readers already saved to their own devices cannot be revoked.
                    </li>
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
                  Audience
                </label>
                <select
                  id="audience-scope"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as BookAudience)}
                  disabled={saving}
                  className={INPUT_CLASS}
                >
                  <option value="public">Everyone</option>
                  {(institutionalAccess || initial.audienceScope === "ptec_members") && (
                    <option value="ptec_members">PTEC members (any membership)</option>
                  )}
                  {(institutionalAccess || initial.audienceScope === "ptec_students") && (
                    <option value="ptec_students">PTEC student members</option>
                  )}
                  {(institutionalAccess || initial.audienceScope === "ptec_staff") && (
                    <option value="ptec_staff">College staff (membership)</option>
                  )}
                  {initial.audienceScope === "unrecognised" && (
                    <option value="unrecognised" disabled>
                      Unrecognised value &mdash; nobody can read it
                    </option>
                  )}
                </select>
                {audience !== "public" && (
                  <ul className="space-y-1 pt-1 text-[11px] leading-4 text-text-muted">
                    {fileAccess === "catalogue_only" ? (
                      <li>&#10007; Catalogue record only wins: members cannot read it either</li>
                    ) : (
                      <li>&#10003; Active members of this audience read it online, after signing in</li>
                    )}
                    <li>&#10007; No download and no offline save &mdash; for members too</li>
                    <li>&#10007; The text is not quoted by search or used to answer AI questions, for anyone</li>
                    <li>&#10003; The catalogue record stays public and searchable by title</li>
                    <li className="pt-1 text-warning-text">
                      Confirm with the system administrator that protected storage is in place before restricting a
                      book. Copies readers already saved to their own devices cannot be revoked.
                    </li>
                  </ul>
                )}
                {!institutionalAccess && (
                  <p className="text-[11px] leading-4 text-text-muted">
                    Institutional access is switched off, so this book is closed to everyone until it is set back to
                    Everyone.
                  </p>
                )}
              </div>
            )}

            {fileAccess !== "public" && (
              <div className="space-y-1.5">
                <label htmlFor="download-reason" className="block text-xs font-bold text-text-heading">
                  Message to readers
                </label>
                <input
                  id="download-reason"
                  value={downloadReason}
                  onChange={(e) => setDownloadReason(e.target.value)}
                  disabled={saving}
                  maxLength={200}
                  placeholder="This book is available for online reading only."
                  className={INPUT_CLASS}
                />
                <p className="text-[11px] leading-4 text-text-muted">
                  Shown to readers in place of the download action. Leave blank for the standard wording.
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
              <h2 className="text-sm font-bold text-text-heading">Cover Image</h2>
              <p className="text-xs text-text-muted">JPEG, PNG, WebP · max 5 MB</p>
            </div>
            {preview && !coverFile && (
              <span
                className="shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold border-success-line bg-success-soft text-success-text"
              >
                Current cover
              </span>
            )}
            {coverFile && (
              <span
                className="shrink-0 rounded-lg border px-2.5 py-1 text-xs font-semibold border-warning-line bg-warning-soft text-warning-text"
              >
                New cover selected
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
                    alt="Cover preview"
                    fill
                    sizes="96px"
                    className="object-cover"
                  />
                  <button
                    type="button"
                    onClick={removeCover}
                    disabled={saving}
                    title="Remove cover"
                    aria-label="Remove cover"
                    className="absolute right-1 top-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white transition-colors hover:bg-black/85 disabled:opacity-50"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <div className="flex h-36 w-24 shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-divider bg-paper text-[11px] font-medium text-text-muted">
                  No cover
                </div>
              )}

              {/* Dropzone */}
              <div
                ref={coverZoneRef}
                role="button"
                tabIndex={saving ? -1 : 0}
                aria-label={preview ? "Replace cover image" : "Upload cover image"}
                className="relative flex h-36 flex-1 flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-divider bg-paper px-4 text-center transition-all hover:border-brand hover:bg-bg-surface cursor-pointer"
                onClick={() => !saving && fileInputRef.current?.click()}
                onKeyDown={(e) => activatePickerFromKeyboard(e, () => !saving && fileInputRef.current?.click())}
              >
                <ImagePlus className="h-6 w-6 text-text-muted" />
                <p className="text-xs text-text-muted leading-tight">
                  {preview
                    ? coverFile
                      ? `Selected: ${coverFile.name}`
                      : "Click to replace cover"
                    : "Click to select cover image"}
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  aria-label="Cover image"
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
              <h2 className="text-sm font-bold text-text-heading">Book Details</h2>
              <p className="text-xs text-text-muted">Title, author, category, and more</p>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {/* Title — full width */}
            <label className="block">
              <FieldLabel required>Title</FieldLabel>
              <input
                name="title"
                required
                defaultValue={initial.title}
                placeholder="Book title"
                disabled={saving}
                className={INPUT_CLASS}
              />
            </label>

            <div className="grid gap-5 md:grid-cols-2">
              {/* Author */}
              <label>
                <FieldLabel required>Author</FieldLabel>
                <input
                  name="author"
                  required
                  defaultValue={initial.author}
                  placeholder="Author or institution"
                  disabled={saving}
                  className={INPUT_CLASS}
                />
              </label>

              {/* Language */}
              <label>
                <FieldLabel required>Language</FieldLabel>
                <input
                  name="language"
                  required
                  defaultValue={initial.language}
                  disabled={saving}
                  className={INPUT_CLASS}
                />
              </label>

              {/* ISBN */}
              <label>
                <FieldLabel>ISBN</FieldLabel>
                <input
                  name="isbn"
                  defaultValue={initial.isbn}
                  placeholder="Optional"
                  disabled={saving}
                  className={INPUT_CLASS}
                />
              </label>

              {/* Publisher */}
              <label>
                <FieldLabel>Publisher</FieldLabel>
                <input
                  name="publisher"
                  defaultValue={initial.publisher}
                  placeholder="Optional"
                  disabled={saving}
                  className={INPUT_CLASS}
                />
              </label>

              {/* License */}
              <label>
                <FieldLabel>License</FieldLabel>
                <select name="license" disabled={saving} defaultValue={initial.license ?? ""} className={SELECT_CLASS}>
                  {LICENSE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>

              {/* Category */}
              <div>
                <FieldLabel required>Category</FieldLabel>
                <SearchableSelect
                  name="category"
                  required
                  options={categories}
                  defaultValue={initial.category}
                  disabled={saving}
                />
              </div>

              {/* Department */}
              <div>
                <FieldLabel required>Department</FieldLabel>
                <SearchableSelect
                  name="department"
                  required
                  options={departments}
                  defaultValue={initial.department}
                  disabled={saving}
                />
              </div>

              {/* Year */}
              <label>
                <FieldLabel>Year</FieldLabel>
                <input
                  name="year"
                  type="number"
                  min="1900"
                  max="2099"
                  defaultValue={initial.year}
                  disabled={saving}
                  className={INPUT_CLASS}
                />
              </label>

              {/* Pages */}
              <label>
                <div className="flex items-center justify-between">
                  <FieldLabel>Pages</FieldLabel>
                  {isDetectingPages && (
                    <span className="flex items-center gap-1 text-[11px] font-medium text-brand animate-pulse">
                      <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-brand border-t-transparent" />
                      Detecting pages…
                    </span>
                  )}
                  {detectedPages && !isDetectingPages && (
                    <span className="text-[11px] font-medium text-success-text">
                      ✓ Detected {detectedPages} pages
                    </span>
                  )}
                </div>
                <input
                  ref={pagesInputRef}
                  name="pages"
                  type="number"
                  min="1"
                  defaultValue={initial.pages}
                  disabled={saving}
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            {/* Summary */}
            <label className="block">
              <FieldLabel required>Summary</FieldLabel>
              <textarea
                name="summary"
                required
                rows={4}
                defaultValue={initial.summary}
                disabled={saving}
                className="focus-field w-full resize-none rounded-xl border border-divider bg-bg-surface p-4 text-sm disabled:bg-paper disabled:opacity-60 placeholder:text-text-muted/60 text-text-body"
              />
            </label>

            {/* Tags */}
            <div>
              <FieldLabel>Keywords / Tags (ពាក្យគន្លឺះ)</FieldLabel>
              <TagInput name="tags" defaultTags={initial.tags} disabled={saving} placement="top" />
            </div>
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
