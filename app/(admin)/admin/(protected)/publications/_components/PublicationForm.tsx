"use client";

// The journal article form: a DOI page for a new article, then four tabs with
// publishing and its checks beside them. Saves are guarded by the revision the
// form opened with, a private copy of unsaved work is kept while typing, and
// publishing is decided by the server.

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";

import {
  discardPublicationDraft,
  loadPublicationDraft,
  publishPublicationValidated,
  savePublicationDraft,
  savePublicationWorkspace,
} from "@/app/actions/publication-workspace";
import { togglePublicationPublishStatus, type PublicationData, type PublicationFileInput } from "@/app/actions/publications";
import { ConfirmDialog, useToast } from "@/components/admin/kit";
import { makeUid, publicationFolder, slugify } from "@/lib/book-utils";
import { articlePath } from "@/lib/journals/urls";
import type { Publication, PublicationFile, PublicationReference } from "@/lib/publications";
import { normalizePublicationReferences, upgradeLegacyCitationTokens, validatePublicationCitations } from "@/lib/publications/citations";
import { buildPublicationReview, type PublicationReviewItem, type PublicationReviewResult } from "@/lib/publications/review";
import { isFreelyAccessible } from "@/lib/seo/publication-seo";
import { SaveBar } from "../../journals/_components/FormParts";
import { SaveButton, useSavedTick } from "../../journals/_components/motion";
import { JournalPageHeader, StatusDot } from "../../journals/_components/PageParts";
import { PANEL, SECONDARY } from "../../journals/_components/styles";
import type { AuthorshipRow } from "./AuthorshipEditor";
import ArticleStart, { DOI_FIELD_ID, type DoiApplyPayload } from "./workspace/ArticleStart";
import { ArticleTabs, TabPanel, tabOf, type ArticleTab } from "./workspace/ArticleTabs";
import DetailsTab from "./workspace/DetailsTab";
import DraftNotice from "./workspace/DraftNotice";
import FilesTab, { type FilesState } from "./workspace/FilesTab";
import MediaTab from "./workspace/MediaTab";
import PublishPanel, { type Fact } from "./workspace/PublishPanel";
import TextTab from "./workspace/TextTab";
import { useTableProblem } from "./workspace/parts";
import {
  SCALAR_FIELDS,
  SOURCE_ID,
  defaultsFromPublication,
  derivedSlug,
  parseFaqs,
  splitLines,
  splitList,
  uploadViaAdminApi,
  type EditorLocale,
  type Scalars,
} from "./workspace/shared";
import { useArticleMedia } from "./workspace/use-article-media";

const KEEP_COPY_AFTER_MS = 3_000;
const CHECK_AFTER_MS = 500;

const NEW_DRAFT_KEY = "ptec.pubdraft.new";

/** Stable per-tab key so a crashed "new article" session can recover. */
function newPublicationDraftKey(): string {
  const key = `new-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  try {
    const existing = sessionStorage.getItem(NEW_DRAFT_KEY);
    if (existing) return existing;
    sessionStorage.setItem(NEW_DRAFT_KEY, key);
  } catch {
    // Blocked storage: the copy is still kept, it just cannot be found again.
  }
  return key;
}

const isFilled = (r: PublicationReference) => !!(r.text.trim() || r.doi || r.url);

type Content = {
  title: string;
  slug: string;
  abstract: string;
  abstractKm: string;
  hasCover: boolean;
  hasPdf: boolean;
  sourceUrl: string;
  authorCount: number;
  references: PublicationReference[];
  /** An administrator's own ruling on the rights (0092). */
  redistributable: boolean;
};
type Checked = { review: PublicationReviewResult; has: Fact[]; mayShare: boolean };

/** The checks the server runs when the article is published, over what is on screen now. */
function runChecks(s: Scalars, c: Content): Checked {
  const kept = c.references.filter(isFilled);
  const review = buildPublicationReview({
    ...s,
    title: c.title,
    slug: c.slug,
    abstract: c.abstract,
    abstract_km: c.abstractKm,
    keywords: splitList(s.keywords, 20),
    subjects: splitList(s.subjects, 12),
    cover_url: c.hasCover ? "cover" : null,
    hasPdf: c.hasPdf,
    sourceUrl: c.sourceUrl,
    authorshipCount: c.authorCount,
    references: kept,
  });
  // The checks leave empty references out, so their numbers can differ from the list's.
  for (const { field, values } of review.items) {
    if (field !== "references" || !values) continue;
    for (const key of ["n", "other"]) if (values[key]) values[key] = c.references.indexOf(kept[values[key] - 1]) + 1;
  }
  const found = new Set(review.items.map((i) => i.code));
  const facts: Record<Fact, boolean> = {
    title: !found.has("missing_title"),
    authors: !found.has("no_authors"),
    journal: !!s.journal_name.trim() && !!(s.volume.trim() || s.issue_no.trim()),
    abstract: !found.has("missing_abstract"),
    keywords: !found.has("missing_keywords"),
    doi: !!s.doi.trim() && !found.has("invalid_publication_doi"),
    fullText: !found.has("missing_full_text_link"),
  };
  return {
    review,
    has: (Object.keys(facts) as Fact[]).filter((f) => facts[f]),
    mayShare: c.redistributable || isFreelyAccessible({ slug: c.slug, title: c.title, publisher: s.publisher, license: s.license }),
  };
}

/** The line under the heading, from the saved record. */
type SavedRecord = Pick<Publication, "title" | "slug"> & Pick<Scalars, "title_km" | "journal_name" | "volume" | "issue_no" | "publication_date">;

export default function PublicationForm({
  initial,
  journalOptions = [],
}: {
  initial?: Publication;
  /**
   * Titles (and admin-confirmed aliases) of the journals in /admin/journals.
   * A name that matches one links the article to that journal when it is saved
   * (migration 0148's trigger does the matching).
   */
  journalOptions?: string[];
}) {
  const t = useTranslations("adminArticles.form");
  const ta = useTranslations("adminArticles");
  const tj = useTranslations("adminJournals");
  const locale = useLocale();
  const toast = useToast();
  const tableProblem = useTableProblem();
  const formRef = useRef<HTMLFormElement>(null);

  const [publicationId, setPublicationId] = useState<string | null>(initial?.id ?? null);
  const [revision, setRevision] = useState<number | null>(initial?.content_revision ?? null);
  const [isPublished, setIsPublished] = useState(initial?.is_published ?? false);
  const [saved, setSaved] = useState<SavedRecord | null>(
    initial ? { ...defaultsFromPublication(initial), title: initial.title, slug: initial.slug } : null,
  );

  const [tab, setTab] = useState<ArticleTab>("details");
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState<"uploading" | "saving" | null>(null);
  const [savedTick, showSavedTick] = useSavedTick();
  const [publishing, setPublishing] = useState(false);
  /** Where the switch was just moved to, until the server has answered. */
  const [wanted, setWanted] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // ── What the article holds ──
  const [title, setTitle] = useState(initial?.title ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [authorRows, setAuthorRows] = useState<AuthorshipRow[]>(
    initial?.authorships?.map(({ author, is_corresponding, affiliation_ids }) => ({ author, is_corresponding, affiliation_ids })) ?? [],
  );
  const [references, setReferences] = useState<PublicationReference[]>(initial?.references ?? []);
  // Legacy positional tokens ([cite:2]) are upgraded to stable-ID tokens once
  // at mount, so reordering references can never change their meaning.
  const [abstracts, setAbstracts] = useState<Record<EditorLocale, string>>(() => ({
    en: upgradeLegacyCitationTokens(initial?.abstract ?? "", initial?.references ?? []),
    km: upgradeLegacyCitationTokens(initial?.abstract_km ?? "", initial?.references ?? []),
  }));
  const [pdfUrl, setPdfUrl] = useState<string | null>(initial?.pdf_url ?? null);
  const [files, setFiles] = useState<FilesState>({
    // The library INDEXES articles (decision 2026-10-02): "link" is a
    // citation-only record, "pdf" a file the library may share. Switching to
    // "link" keeps an existing PDF until the save, so switching back loses nothing.
    fullText: initial?.pdf_url ? "pdf" : "link",
    sourceUrl: initial?.source_url ?? "",
    pdfFile: null,
    // Unset on a record from before migration 0125, and that means allowed.
    allowDownload: initial?.allow_download ?? true,
    downloadReason: initial?.download_disabled_reason ?? "",
    cover: { url: initial?.cover_url ?? null, file: null },
    siFiles: initial?.files ?? [],
    newSiFiles: [],
  });

  // The plain fields keep their own text. New `defaults` reach them by a new `epoch`, which remounts them.
  const [defaults, setDefaults] = useState<Scalars>(() => defaultsFromPublication(initial));
  const [epoch, setEpoch] = useState(0);

  const [doiStepOpen, setDoiStepOpen] = useState(!initial);
  const [filledFrom, setFilledFrom] = useState<string | null>(null);

  // ── Checks ──
  const finalSlug = slugify(slug || title);
  const content: Content = {
    title,
    slug: finalSlug,
    abstract: abstracts.en,
    abstractKm: abstracts.km,
    hasCover: !!(files.cover.file || files.cover.url),
    hasPdf: files.fullText === "pdf" && !!(files.pdfFile || pdfUrl),
    sourceUrl: files.sourceUrl,
    authorCount: authorRows.length,
    references,
    redistributable: initial?.fulltext_redistributable === true,
  };
  const [checked, setChecked] = useState<Checked>(() => runChecks(defaults, content));
  /**
   * A draft is allowed to be incomplete, so what blocks publishing is shown at
   * the fields only once someone asked for it: by following a check, or by
   * publishing.
   */
  const [showIssues, setShowIssues] = useState(false);
  /** What the last save was refused for, by field. */
  const [saveIssues, setSaveIssues] = useState<Record<string, string>>({});
  const issues: Record<string, string> = { ...saveIssues };
  if (showIssues) for (const item of checked.review.errors) if (item.field) issues[item.field] ??= t(`check.${item.code}`, item.values);

  // ── Unsaved work ──
  const [copy, setCopy] = useState<"none" | "kept" | "failed">("none");
  const [foundDraft, setFoundDraft] = useState<{ payload: Record<string, unknown>; updatedAt: string; stale: boolean } | null>(null);
  const draftKey = useRef<string | null>(null);
  const sequence = useRef(0);
  /** One draft request at a time, so a late save cannot bring back a copy that was just deleted. */
  const draftQueue = useRef<Promise<unknown>>(Promise.resolve());
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const checkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  /** Counts changes, so a save knows whether something was typed while it was on its way. */
  const changes = useRef(0);
  /** The functions of the newest render: a timer started by one keystroke must see what the next ones changed. */
  const latest = useRef<{ check: () => void; keepCopy: () => void; save: () => void } | null>(null);

  const setUnsaved = useCallback((on: boolean) => {
    dirtyRef.current = on;
    setDirty(on);
  }, []);

  const markDirty = useCallback(() => {
    changes.current += 1;
    setUnsaved(true);
    if (checkTimer.current) clearTimeout(checkTimer.current);
    checkTimer.current = setTimeout(() => latest.current?.check(), CHECK_AFTER_MS);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    setCopy("none");
    copyTimer.current = setTimeout(() => latest.current?.keepCopy(), KEEP_COPY_AFTER_MS);
  }, [setUnsaved]);

  const media = useArticleMedia(publicationId, markDirty);

  function readScalars(): Scalars {
    const data = formRef.current ? new FormData(formRef.current) : null;
    return Object.fromEntries(SCALAR_FIELDS.map((key) => [key, String(data?.get(key) ?? defaults[key])])) as Scalars;
  }

  function draftTarget() {
    if (publicationId) return { publicationId };
    draftKey.current ??= newPublicationDraftKey();
    return { draftKey: draftKey.current };
  }

  function keepCopy() {
    // A save on its way reschedules this if anything is left unsaved.
    if (savingRef.current || !dirtyRef.current) return;
    const target = draftTarget();
    const payload = {
      scalars: readScalars(),
      title,
      slug,
      abstract: abstracts.en,
      abstractKm: abstracts.km,
      references,
      authorRows,
      existingSiFiles: files.siFiles,
      fullText: files.fullText,
      sourceUrl: files.sourceUrl,
      allowDownload: files.allowDownload,
      downloadReason: files.downloadReason,
      ...media.forDraft(),
    };
    // From the clock: a count from 0 is refused as out of date by a copy an earlier visit kept.
    sequence.current = Math.max(sequence.current + 1, Date.now());
    const mine = sequence.current;
    draftQueue.current = draftQueue.current.then(async () => {
      const res = await savePublicationDraft(target, payload, revision ?? 0, mine).catch(() => ({ status: "error" as const }));
      setCopy(res.status === "saved" ? "kept" : "failed");
    });
  }

  function dropDraft(target: ReturnType<typeof draftTarget>) {
    draftQueue.current = draftQueue.current.then(() => discardPublicationDraft(target)).catch(() => undefined);
    return draftQueue.current;
  }

  useEffect(() => {
    latest.current = { check: () => setChecked(runChecks(readScalars(), content)), keepCopy, save: () => void save() };
  });

  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      if (checkTimer.current) clearTimeout(checkTimer.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadPublicationDraft(draftTarget())
      .then((res) => {
        if (cancelled || res.status !== "found") return;
        setFoundDraft({ payload: res.payload, updatedAt: res.updatedAt, stale: revision !== null && res.baseRevision < revision });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Once: which draft this is does not change while the form is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Changes ──
  const changeFiles = (change: Partial<FilesState>) => {
    setFiles((f) => ({ ...f, ...change }));
    markDirty();
  };
  const clearIssue = (field: string) =>
    setSaveIssues((all) => (field in all ? Object.fromEntries(Object.entries(all).filter(([key]) => key !== field)) : all));

  function restoreDraft() {
    const payload = foundDraft?.payload;
    if (!payload) return;
    const text = (key: string) => (typeof payload[key] === "string" ? (payload[key] as string) : undefined);
    if (payload.scalars) setDefaults((prev) => ({ ...prev, ...(payload.scalars as Partial<Scalars>) }));
    // Always, not only for new defaults: the remount is what tells SlugField
    // that the restored address was picked by hand.
    setEpoch((e) => e + 1);
    setTitle((prev) => text("title") ?? prev);
    setSlug((prev) => text("slug") ?? prev);
    setAbstracts((prev) => ({ en: text("abstract") ?? prev.en, km: text("abstractKm") ?? prev.km }));
    if (Array.isArray(payload.references)) setReferences(normalizePublicationReferences(payload.references));
    if (Array.isArray(payload.authorRows)) setAuthorRows((payload.authorRows as AuthorshipRow[]).filter((row) => row?.author?.id));
    setFiles((prev) => ({
      ...prev,
      siFiles: Array.isArray(payload.existingSiFiles) ? (payload.existingSiFiles as PublicationFile[]) : prev.siFiles,
      fullText: payload.fullText === "pdf" || payload.fullText === "link" ? payload.fullText : prev.fullText,
      sourceUrl: text("sourceUrl") ?? prev.sourceUrl,
      allowDownload: typeof payload.allowDownload === "boolean" ? payload.allowDownload : prev.allowDownload,
      downloadReason: text("downloadReason") ?? prev.downloadReason,
    }));
    media.restore(payload);
    setFoundDraft(null);
    setDoiStepOpen(false);
    markDirty();
  }

  /** Only what Crossref stated is written; a fact it does not have leaves the field as it was. */
  function applyFromDoi({ article, journalName, authorships }: DoiApplyPayload) {
    const now = readScalars();
    const keep = (next: string | null | undefined, prev: string) => (next?.trim() ? next : prev);
    setDefaults({
      ...now,
      journal_name: keep(journalName, now.journal_name),
      volume: keep(article.volume, now.volume),
      issue_no: keep(article.issue, now.issue_no),
      page_start: keep(article.pageStart, now.page_start),
      page_end: keep(article.pageEnd, now.page_end),
      article_no: keep(article.articleNo, now.article_no),
      publication_date: keep(article.publicationDate, now.publication_date),
      doi: article.doi,
      publisher: keep(article.publisher, now.publisher),
      license: keep(article.license, now.license),
      language: keep(article.language, now.language),
    });
    setEpoch((e) => e + 1);
    if (article.title) {
      setTitle(article.title);
      setSlug(derivedSlug(article.title));
    }
    if (article.abstract) setAbstracts((prev) => ({ ...prev, en: article.abstract as string }));
    if (article.references.length > 0) {
      setReferences(normalizePublicationReferences(article.references.map((r) => ({ text: r.text, doi: r.doi }))));
    }
    if (authorships.length > 0) setAuthorRows(authorships);
    // A DOI is a link to the full text: start as a citation-only record.
    setFiles((f) => ({ ...f, fullText: "link" }));
    setFilledFrom(article.doi);
    markDirty();
  }

  // ── Going to a field ──
  function focusField(to: ArticleTab, field: string) {
    setTab(to);
    if (to === "text") setPreview(false);
    // Two frames: after a request the tab is not drawn yet in the first.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = document.getElementById(`pf-field-${field}`);
        el?.scrollIntoView({ block: "center" });
        el?.focus({ preventScroll: true });
      }),
    );
  }
  function goTo(item: PublicationReviewItem) {
    setShowIssues(true);
    focusField(tabOf(item), item.field === "citations" ? SOURCE_ID.en : (item.field ?? "authors"));
  }

  // ── Save ──
  function buildData(s: Scalars, stored: { pdfUrl: string | null; coverUrl: string | null }): PublicationData {
    const orNull = (value: string) => value.trim() || null;
    return {
      slug: finalSlug,
      title: title.trim(),
      title_km: orNull(s.title_km),
      article_type: s.article_type || "article",
      journal_name: orNull(s.journal_name),
      volume: orNull(s.volume),
      issue_no: orNull(s.issue_no),
      page_start: orNull(s.page_start),
      page_end: orNull(s.page_end),
      article_no: orNull(s.article_no),
      doi: orNull(s.doi),
      publication_date: s.publication_date || null,
      abstract: orNull(abstracts.en),
      abstract_km: orNull(abstracts.km),
      keywords: splitList(s.keywords, 20),
      publisher: orNull(s.publisher),
      isbn: orNull(s.isbn),
      subjects: splitList(s.subjects, 12),
      table_of_contents: splitLines(s.table_of_contents, 100)
        .map((line) => {
          const [entry, page] = line.split("::").map((part) => part.trim());
          return { title: entry, page: page || null };
        })
        .filter((e) => e.title),
      learning_outcomes: splitLines(s.learning_outcomes, 20),
      faqs: parseFaqs(s.faqs),
      license: orNull(s.license),
      copyright: orNull(s.copyright),
      language: s.language || "en",
      cover_url: stored.coverUrl,
      pdf_url: stored.pdfUrl,
      source_url: orNull(files.sourceUrl),
      allow_download: files.allowDownload,
      // Cleared while downloads are on, so an old message cannot come back months later.
      download_disabled_reason: files.allowDownload ? null : orNull(files.downloadReason),
      references: references.filter(isFilled),
    };
  }

  /** Why the article cannot be saved as it is. Sends the librarian to the place, and answers true. */
  function refused(): boolean {
    if (!title.trim()) {
      setError(t("error.title"));
      setSaveIssues({ title: t("check.missing_title") });
      focusField("details", "title");
      return true;
    }
    const kept = references.filter(isFilled);
    const found = validatePublicationCitations(kept, [
      { id: SOURCE_ID.en, text: abstracts.en },
      { id: SOURCE_ID.km, text: abstracts.km },
    ]).errors;
    if (found.length > 0) {
      const named = found.map((i) => t(`check.${i.code}`, { n: references.indexOf(kept[i.referenceIndex ?? 0]) + 1 }));
      setError(t("error.references", { list: [...new Set(named)].slice(0, 3).join(" · ") }));
      focusField("text", found[0].field === "citation" ? (found[0].token && abstracts.en.includes(found[0].token) ? SOURCE_ID.en : SOURCE_ID.km) : "references");
      return true;
    }
    const problem = media.problem();
    if (problem) {
      setError(problem.kind === "uploading" ? t("error.imagesUploading") : t("error.table", { n: problem.n, problem: tableProblem(problem.problem) }));
      setTab("media");
      return true;
    }
    return false;
  }

  async function save() {
    if (savingRef.current) return;
    setError(null);
    setSaveIssues({});
    if (refused()) return;

    // Read before anything is awaited: what is typed from here on belongs to the next save.
    const scalars = readScalars();
    const startedAt = changes.current;
    const { fullText, pdfFile, cover, siFiles, newSiFiles } = files;
    const uploads = !!(fullText === "pdf" && pdfFile) || !!cover.file || newSiFiles.length > 0;
    savingRef.current = true;
    setSaving(uploads ? "uploading" : "saving");
    try {
      const uid = makeUid();
      // The slug may be Khmer or very long; storage segments may be neither (lib/storage/folder-name.ts).
      const folder = publicationFolder(finalSlug, uid);
      // A citation-only record saves no PDF, even one the form still holds.
      let nextPdfUrl = fullText === "pdf" ? pdfUrl : null;
      if (fullText === "pdf" && pdfFile) nextPdfUrl = await uploadViaAdminApi(pdfFile, `${folder}/article.pdf`);
      let coverUrl = cover.url;
      if (cover.file) {
        const ext = cover.file.name.split(".").pop()?.toLowerCase() || "jpg";
        coverUrl = await uploadViaAdminApi(cover.file, `${folder}/cover.${ext}`);
      }
      const uploadedSi: PublicationFile[] = [];
      for (const [i, si] of newSiFiles.entries()) {
        const seq = String(siFiles.length + i + 1).padStart(2, "0");
        const ext = si.file.name.split(".").pop()?.toLowerCase() || "pdf";
        const url = await uploadViaAdminApi(si.file, `${folder}/si-${seq}.${ext}`);
        uploadedSi.push({
          id: `saved-${uid}-${i}`,
          label: si.label || si.file.name,
          file_url: url,
          file_type: ext,
          size_bytes: si.file.size,
          sort_order: siFiles.length + i,
        });
      }
      setSaving("saving");

      const result = await savePublicationWorkspace({
        publicationId,
        expectedRevision: revision,
        data: buildData(scalars, { pdfUrl: nextPdfUrl, coverUrl }),
        authorships: authorRows.map((row, i) => ({
          author_id: row.author.id,
          author_order: i + 1,
          is_corresponding: row.is_corresponding,
          affiliation_ids: row.affiliation_ids,
        })),
        files: [...siFiles, ...uploadedSi].map(
          ({ label, file_url, file_type, size_bytes }, i): PublicationFileInput => ({ label, file_url, file_type, size_bytes, sort_order: i }),
        ),
      });
      if (!result.success) {
        if (result.conflict) setError(t("error.conflict"));
        else if (/slug already exists/i.test(result.error)) {
          setError(t("error.slugTaken"));
          setSaveIssues({ slug: t("slugTaken") });
          focusField("details", "slug");
        } else setError(t("error.save", { reason: result.error }));
        return;
      }

      // Stored. Only what this save sent is settled; anything picked or typed since stays as it is.
      const oldTarget = draftTarget();
      setPublicationId(result.id);
      setRevision(result.revision);
      setPdfUrl(nextPdfUrl);
      setFilledFrom(null);
      setSaved({ ...scalars, title: title.trim(), slug: finalSlug });
      setFiles((f) => ({
        ...f,
        pdfFile: f.pdfFile === pdfFile ? null : f.pdfFile,
        cover: f.cover === cover ? { url: coverUrl, file: null } : f.cover,
        siFiles: [...f.siFiles, ...uploadedSi],
        newSiFiles: f.newSiFiles.filter((x) => !newSiFiles.some((sent) => sent.key === x.key)),
      }));
      if (!publicationId) {
        try {
          sessionStorage.removeItem(NEW_DRAFT_KEY);
        } catch {
          // Blocked storage held no key.
        }
        // A reload now opens this article, not another new one.
        window.history.replaceState(null, "", `/admin/publications/edit/${result.id}`);
      }

      const mediaProblem = await media.save(result.id).catch((e: unknown) => (e instanceof Error ? e.message : String(e)));
      if (copyTimer.current) clearTimeout(copyTimer.current);
      void dropDraft(oldTarget);
      if (mediaProblem === null) {
        toast.success(t("saved"));
        showSavedTick();
      } else {
        setError(t("error.media", { reason: mediaProblem }));
        setTab("media");
      }
      if (mediaProblem === null && changes.current === startedAt) {
        setUnsaved(false);
        setCopy("none");
      }
    } catch (e) {
      setError(t("error.save", { reason: e instanceof Error ? e.message : String(e) }));
    } finally {
      savingRef.current = false;
      setSaving(null);
      // Whatever is still unsaved gets its copy again.
      if (dirtyRef.current) copyTimer.current = setTimeout(() => latest.current?.keepCopy(), KEEP_COPY_AFTER_MS);
      checkTimer.current = setTimeout(() => latest.current?.check(), CHECK_AFTER_MS);
    }
  }

  async function discard() {
    if (copyTimer.current) clearTimeout(copyTimer.current);
    setUnsaved(false);
    await dropDraft(draftTarget());
    window.location.reload();
  }

  // ── Publish ──
  async function setPublished(on: boolean) {
    if (!publicationId || publishing) return;
    setPublishing(true);
    setWanted(on);
    setPublishError(null);
    try {
      const res = on ? await publishPublicationValidated(publicationId) : await togglePublicationPublishStatus(publicationId, false);
      if (res.success) {
        setIsPublished(on);
        toast.success(ta(on ? "publishDone" : "unpublishDone", { count: 1 }));
        return;
      }
      const review = "review" in res ? (res.review as PublicationReviewResult | undefined) : undefined;
      if (review && !review.publishable) {
        setPublishError(t("publishRefused"));
        setChecked((c) => ({ ...c, review }));
        goTo(review.errors[0]);
      } else setPublishError(t("publishFailed", { reason: res.error ?? "" }));
    } catch (e) {
      setPublishError(t("publishFailed", { reason: e instanceof Error ? e.message : String(e) }));
    } finally {
      setPublishing(false);
      setWanted(null);
    }
  }

  /** The form stays mounted (hidden) behind the DOI page, so going back there loses nothing typed. */
  function showForm(open: boolean) {
    setDoiStepOpen(!open);
    requestAnimationFrame(() => document.getElementById(open ? "pf-field-title" : DOI_FIELD_ID)?.focus());
  }

  // Cmd/Ctrl+S saves from anywhere in the form. On the DOI page there is no article in view to save.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      if (!doiStepOpen) latest.current?.save();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doiStepOpen]);

  const numbers = saved
    ? [saved.volume && tj("volumeShort", { volume: saved.volume }), saved.issue_no && tj("numberShort", { number: saved.issue_no })]
        .filter(Boolean)
        .join(locale === "km" ? " " : ", ")
    : "";
  const year = saved?.publication_date.slice(0, 4);
  const issueLine = [numbers, year && (numbers ? `(${year})` : year)].filter(Boolean).join(" ");
  const recordLine = [saved?.journal_name, issueLine].filter(Boolean).join(" · ");

  const draftNotice = foundDraft && (
    <DraftNotice
      updatedAt={foundDraft.updatedAt}
      stale={foundDraft.stale}
      onRestore={restoreDraft}
      onDiscard={() => {
        setFoundDraft(null);
        void dropDraft(draftTarget());
      }}
    />
  );
  const status = saving
    ? saving === "uploading"
      ? t("uploading")
      : tj("saving")
    : dirty
      ? copy === "kept"
        ? t("draftKept")
        : copy === "failed"
          ? t("draftFailed")
          : tj("unsaved")
      : saved
        ? t("allSaved")
        : t("notSavedYet");

  return (
    <>
      {doiStepOpen && (
        <ArticleStart
          draftNotice={draftNotice}
          onApply={(payload) => {
            applyFromDoi(payload);
            showForm(true);
          }}
          onSkip={() => showForm(true)}
        />
      )}
      <div hidden={doiStepOpen} className="journal-page">
        <JournalPageHeader
          back={ta("start.back")}
          backHref="/admin/publications"
          title={saved ? saved.title.trim() || saved.title_km.trim() || t("untitled") : ta("start.title")}
          description={recordLine || undefined}
          actions={
            saved && (
              <>
                <StatusDot on={isPublished} label={isPublished ? tj("published") : tj("draft")} />
                {isPublished && (
                  <a href={articlePath(saved.slug)} target="_blank" rel="noopener noreferrer" className={SECONDARY}>
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    {tj("viewPage")}
                    <span className="sr-only"> ({tj("newTab")})</span>
                  </a>
                )}
              </>
            )
          }
        />
        {draftNotice && <div className="mt-4">{draftNotice}</div>}
        <div className="mb-5 mt-4">
          <ArticleTabs active={tab} onChange={setTab} />
        </div>

        {/* The ref and the change handler are load-bearing: every plain field is read from this element and reports through it. */}
        <form
          ref={formRef}
          noValidate
          onChange={markDirty}
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_280px] xl:items-start">
            {/* Every panel stays mounted, so what is typed survives a change of tab. */}
            <div className={`${PANEL} @container min-w-0`}>
              <TabPanel tab="details" active={tab}>
                <DetailsTab
                  publicationId={publicationId}
                  defaults={defaults}
                  epoch={epoch}
                  title={title}
                  onTitle={(v) => {
                    setTitle(v);
                    clearIssue("title");
                  }}
                  slug={slug}
                  onSlug={(v) => {
                    if (v === slug) return;
                    setSlug(v);
                    clearIssue("slug");
                    markDirty();
                  }}
                  authors={authorRows}
                  onAuthors={(rows) => {
                    setAuthorRows(rows);
                    markDirty();
                  }}
                  journalOptions={journalOptions}
                  issues={issues}
                  markDirty={markDirty}
                  filledFrom={filledFrom}
                  onOpenDoi={publicationId ? null : () => showForm(false)}
                  onDeleted={() => {
                    if (copyTimer.current) clearTimeout(copyTimer.current);
                    setUnsaved(false);
                  }}
                />
              </TabPanel>
              <TabPanel tab="text" active={tab}>
                <TextTab
                  abstracts={abstracts}
                  onChangeAbstract={(l, text) => {
                    setAbstracts((prev) => ({ ...prev, [l]: text }));
                    markDirty();
                  }}
                  references={references}
                  onChangeReferences={(rows) => {
                    setReferences(rows);
                    markDirty();
                  }}
                  preview={preview}
                  onPreview={setPreview}
                />
              </TabPanel>
              <TabPanel tab="media" active={tab}>
                <MediaTab media={media} slug={finalSlug} />
              </TabPanel>
              <TabPanel tab="files" active={tab}>
                <FilesTab value={files} onChange={changeFiles} hasStoredPdf={!!pdfUrl} mayShare={checked.mayShare} issues={issues} />
              </TabPanel>
            </div>

            <PublishPanel
              review={checked.review}
              has={checked.has}
              // An article nobody has started has nothing wrong with it yet.
              quiet={!publicationId && !dirty && !showIssues}
              isPublished={isPublished}
              wanted={wanted}
              isSaved={!!publicationId}
              dirty={dirty}
              busy={publishing || saving !== null}
              error={publishError}
              onPublish={() => void setPublished(true)}
              onUnpublish={() => void setPublished(false)}
              onGoTo={goTo}
            />
          </div>

          <div className="sticky bottom-4 z-30 mt-5 xl:mr-[300px]">
            <SaveBar dirty={dirty} status={status} error={error}>
              {dirty && (
                <button type="button" className={SECONDARY} disabled={saving !== null} onClick={() => setConfirmDiscard(true)}>
                  {tj("discard")}
                </button>
              )}
              <SaveButton
                label={publicationId ? tj("saveChanges") : t("saveDraft")}
                phase={saving ? "saving" : "idle"}
                saved={savedTick && !dirty}
                disabled={!!publicationId && !dirty}
              />
            </SaveBar>
          </div>
        </form>

        <ConfirmDialog
          open={confirmDiscard}
          title={t("discardTitle")}
          description={t("discardBody")}
          confirmLabel={tj("discard")}
          cancelLabel={tj("cancel")}
          onCancel={() => setConfirmDiscard(false)}
          onConfirm={() => {
            setConfirmDiscard(false);
            void discard();
          }}
        />
      </div>
    </>
  );
}
