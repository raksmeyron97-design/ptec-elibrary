"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ChartLine, Pencil, Trash2 } from "lucide-react";
import EbookActionsMenu from "@/components/admin/ebooks/EbookActionsMenu";
import { languageLabel } from "@/components/admin/ebooks/language-label";
import { LongTitle } from "@/components/admin/kit";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { scoreEbookQuality } from "@/lib/admin/ebook-quality";
import {
  EBOOK_STATUS_LABELS,
  LARGE_FILE_KB,
  formatFileSize,
  type EbookListClientRow,
  type EbookStatus,
} from "@/lib/admin/ebooks-shared";

export type EbookRowActions = {
  onPublish: (id: string) => void;
  onUnpublish: (id: string) => void;
  onArchive: (id: string) => void;
  onRestore: (id: string) => void;
  onSubmitForReview: (id: string) => void;
  onVerify: (id: string) => void;
  onUnverify: (id: string) => void;
  onFeature: (id: string) => void;
  onUnfeature: (id: string) => void;
  onDeleteRequest: (id: string, title: string) => void;
};

/** What the table and the phone list are both given. */
export type EbookRowsProps = {
  rows: EbookListClientRow[];
  selectedIds: Set<string>;
  busyId: string | null;
  onToggleSelect: (id: string) => void;
  /** `books: write`. Without it every control that changes a book is absent,
   *  not disabled. */
  canWrite: boolean;
  actions: EbookRowActions;
};

/** The title opens the editor, or the figures for someone who may only look. */
export function BookTitle({ book, canWrite }: { book: EbookListClientRow; canWrite: boolean }) {
  return (
    <LongTitle title={book.title}>
      <Link href={canWrite ? `/admin/edit/${book.id}` : `/admin/books/${book.id}/analytics`} className="adm-title ebk-title" dir="auto">
        <span className="adm-clamp">{book.title}</span>
      </Link>
    </LongTitle>
  );
}

/** "PDF · Khmer · 8.4 MB" */
export function BookFile({ book }: { book: EbookListClientRow }) {
  const t = useTranslations("adminEbooks.languages");
  return (
    <div className="adm-meta">
      {[
        (book.fileFormat ?? "PDF").toUpperCase(),
        book.language && languageLabel(book.language, t),
        book.fileSizeKb ? formatFileSize(book.fileSizeKb) : null,
      ]
        .filter(Boolean)
        .join(" · ")}
    </div>
  );
}

/**
 * What is wrong with the record, and nothing when all is well: a clean row
 * means a healthy one. A broken file comes from the stored file check, so no
 * line means "present", not "checked this second".
 */
export function BookIssues({ book }: { book: EbookListClientRow }) {
  const t = useTranslations("adminEbooks");
  const { score, tier, missing } = scoreEbookQuality(book);
  const bad: string[] = [];
  const words: string[] = [];

  if (book.fileBroken) bad.push(t("fileHealth.brokenFile"));
  else if (!book.hasFile) bad.push(t("fileHealth.missingPdf"));
  if (book.coverBroken) bad.push(t("fileHealth.brokenCover"));
  else if (!book.coverUrl) words.push(t("fileHealth.noCover"));
  if ((book.fileSizeKb ?? 0) >= LARGE_FILE_KB) words.push(t("fileHealth.largeFile"));

  if (tier === "needs_review" || tier === "incomplete") {
    // The cover and the file have their own words above.
    const fields = missing.filter((m) => m.key !== "cover" && m.key !== "pdf").map((m) => t(`fields.${m.key}`));
    if (fields.length > 0) words.push(t("qualityBadge.missing", { fields: fields.join(", ") }));
    words.push(t("qualityBadge.score", { score }));
  }
  if (bad.length + words.length === 0) return null;

  return (
    <div className="ebk-issues">
      {bad.length > 0 && <strong>{bad.join(" · ")}</strong>}
      {bad.length > 0 && words.length > 0 && " · "}
      {words.join(" · ")}
    </div>
  );
}

const STATUS_WORD: Record<EbookStatus, string> = {
  draft: "ebk-quiet",
  pending_review: "adm-word--wait",
  published: "adm-word--plain",
  rejected: "adm-word--bad",
  archived: "ebk-quiet",
};

/**
 * Three separate facts: is it published, has a librarian checked it, is it on
 * the public shelf. "Not verified" is shown for a live book only: that is
 * where readers see the warning.
 */
export function BookStatus({ book }: { book: EbookListClientRow }) {
  const t = useTranslations("adminEbooks");
  return (
    <div className="ebk-status">
      <span className={`adm-word ${STATUS_WORD[book.status] ?? "ebk-quiet"}`}>
        {EBOOK_STATUS_LABELS[book.status] ? t(`status.${book.status}`) : book.status}
      </span>
      {book.status === "published" &&
        (book.verifiedAt ? (
          <span className="ebk-quiet" title={t("verification.verifiedTitle")}>
            {t("verification.verified")}
          </span>
        ) : (
          <span className="ebk-warn" title={t("verification.unverifiedTitle")}>
            {t("verification.unverified")}
          </span>
        ))}
      {book.featuredAt && (
        <span className="ebk-quiet" title={t("featuredFilter.badgeTitle")}>
          {book.featuredPosition
            ? t("featuredFilter.badgeWithPosition", { position: book.featuredPosition })
            : t("featuredFilter.featured")}
        </span>
      )}
    </div>
  );
}

/** "Views 46" opens the book's analytics; "Downloads 6" stands under it. */
export function BookEngagement({ book }: { book: EbookListClientRow }) {
  const t = useTranslations("adminEbooks.table");
  const nf = numberFormat(useLocale());
  return (
    <div className="ebk-engagement">
      <Link href={`/admin/books/${book.id}/analytics`} title={t("analyticsFor", { title: book.title })}>
        {t("viewsCount", { count: nf.format(book.viewCount) })}
        <span className="sr-only"> · {t("analyticsFor", { title: book.title })}</span>
      </Link>
      <span>{t("downloadsCount", { count: nf.format(book.downloadCount) })}</span>
    </div>
  );
}

export function BookActions({
  book,
  busy,
  canWrite,
  actions,
}: {
  book: EbookListClientRow;
  busy: boolean;
  canWrite: boolean;
  actions: EbookRowActions;
}) {
  const t = useTranslations("adminEbooks");
  if (!canWrite) {
    return (
      <div className="ebk-actions">
        <Link
          href={`/admin/books/${book.id}/analytics`}
          className="adm-act"
          aria-label={t("table.analyticsFor", { title: book.title })}
          title={t("table.analytics")}
        >
          <ChartLine aria-hidden="true" />
        </Link>
      </div>
    );
  }
  return (
    <div className="ebk-actions">
      <Link href={`/admin/edit/${book.id}`} className="adm-act" aria-label={t("table.editFor", { title: book.title })} title={t("table.edit")}>
        <Pencil aria-hidden="true" />
      </Link>
      <button
        type="button"
        className="adm-act adm-act--danger"
        aria-label={t("table.deleteFor", { title: book.title })}
        title={t("actions.delete")}
        disabled={busy}
        onClick={() => actions.onDeleteRequest(book.id, book.title)}
      >
        <Trash2 aria-hidden="true" />
      </button>
      <EbookActionsMenu book={book} busy={busy} actions={actions} />
    </div>
  );
}
