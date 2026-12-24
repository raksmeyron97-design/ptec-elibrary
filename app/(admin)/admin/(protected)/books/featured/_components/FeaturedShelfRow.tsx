"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, GripVertical, X } from "lucide-react";

import { numberFormat } from "@/components/admin/dashboard/formatters";
import { bookDate } from "@/components/admin/ebooks/dates";
import EbookCover from "@/components/admin/ebooks/EbookCover";
import { featuredRowWarning } from "@/lib/books/featured";
import type { FeaturedBookRow } from "@/app/actions/featured-books";

/**
 * One book on the shelf.
 *
 * Extracted from FeaturedBooksClient so the parent owns the draft order, the
 * save lifecycle and the dialog, and this owns how a row reads and what it
 * offers. It holds no state: every interaction is reported upward, because the
 * order is a single draft and a row that could move itself would be a second
 * place the shelf's order lives.
 *
 * Read-only viewers get the row and none of the machinery — the drag handle,
 * the `draggable` attribute, the arrows and Remove are absent together.
 * Hiding reorder arrows while leaving the row draggable is a control that only
 * looks gone.
 */
export default function FeaturedShelfRow({
  book,
  index,
  total,
  canCurate,
  saving,
  isBusy,
  isDragging,
  onMove,
  onDragStart,
  onDragEnd,
  onDrop,
  onRemove,
}: {
  book: FeaturedBookRow;
  index: number;
  total: number;
  canCurate: boolean;
  saving: boolean;
  isBusy: boolean;
  isDragging: boolean;
  onMove: (id: string, delta: -1 | 1) => void;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onDrop: (id: string) => void;
  onRemove: (book: FeaturedBookRow) => void;
}) {
  const t = useTranslations("adminEbooks.featured");
  const locale = useLocale();
  const warning = featuredRowWarning(book);

  const date = bookDate(book.featuredAt, locale) ?? "–";

  return (
    <li
      draggable={canCurate && !saving}
      onDragStart={() => canCurate && onDragStart(book.id)}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        if (canCurate) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop(book.id);
      }}
      data-dragging={isDragging || undefined}
      aria-busy={isBusy || undefined}
    >
      {canCurate && (
        <span className="ebk-grip" aria-hidden="true">
          <GripVertical />
        </span>
      )}
      <span className="ebk-place">{numberFormat(locale).format(index + 1)}</span>
      <EbookCover coverUrl={book.coverUrl} title={book.title} size="large" />

      <div className="ebk-order-text">
        {canCurate ? (
          <Link href={`/admin/edit/${book.id}`} className="adm-title ebk-title" dir="auto">
            {book.title}
          </Link>
        ) : (
          <div className="adm-title" dir="auto">
            {book.title}
          </div>
        )}
        <div className="ebk-soft">{[book.author ?? t("noAuthor"), book.category].filter(Boolean).join(" · ")}</div>
        {warning && <div className="ebk-issues">{t(`warning.${warning}`)}</div>}
      </div>

      <div className="adm-meta ebk-order-by">
        {book.featuredBy ? (
          <>
            <span>{t("featuredBy", { name: book.featuredBy.name })}</span> <span>{date}</span>
          </>
        ) : (
          t("provenanceUnknown", { date })
        )}
      </div>

      {canCurate && (
        <div className="ebk-actions">
          <button
            type="button"
            id={`feature-up-${book.id}`}
            className="adm-act"
            onClick={() => onMove(book.id, -1)}
            disabled={index === 0 || saving}
            aria-label={t("moveUpFor", { title: book.title })}
          >
            <ArrowUp aria-hidden="true" />
          </button>
          <button
            type="button"
            id={`feature-down-${book.id}`}
            className="adm-act"
            onClick={() => onMove(book.id, 1)}
            disabled={index === total - 1 || saving}
            aria-label={t("moveDownFor", { title: book.title })}
          >
            <ArrowDown aria-hidden="true" />
          </button>
          <button
            type="button"
            className="adm-act adm-act--danger"
            onClick={() => onRemove(book)}
            disabled={saving}
            aria-label={t("removeFor", { title: book.title })}
            title={t("remove")}
          >
            <X aria-hidden="true" />
          </button>
        </div>
      )}
    </li>
  );
}
