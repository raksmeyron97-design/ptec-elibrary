"use client";

// components/ui/books/listing/ResultsGrid.tsx
//
// The results list, plus the phone's "Show 24 more".
//
// The first page arrives server-rendered as `children` (so it is in the HTML,
// crawlable, and needs no JavaScript). Below `md` the numbered pagination is
// replaced by a button that appends the next slice in place through the
// existing load-more action (keyset pagination, lib/books-data.ts) — the
// pagination links stay in the document for crawlers and for wider screens.
//
// `data-view` is written by ViewToggle; the listing card restyles from it.

import { useState, useTransition, type ReactNode } from "react";
import BookCard from "@/components/ui/books/BookCard";
import { loadMoreBooks } from "@/app/actions/books";
import type { BookCursor, BooksListParams } from "@/lib/books-data";
import type { BookCardData } from "@/lib/books/card-data";
import { listingNumber } from "@/lib/books/listing";

/** "{name}" placeholders filled from `values` (message templates arrive raw). */
function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");
}

/**
 * Keyed by the listing URL at the call site: a new filter, sort or page is a
 * new list, so the slices appended to the old one must not survive it.
 */
export default function ResultsGrid({
  id,
  labelledBy,
  children,
  params,
  cursor,
  pageSize,
  shown,
  total,
  locale,
  labels,
}: {
  id: string;
  labelledBy: string;
  children: ReactNode;
  params: BooksListParams;
  /** Where the next slice starts; null when the first page is the last. */
  cursor: BookCursor | null;
  pageSize: number;
  /** Cards already on the page (the server-rendered first page). */
  shown: number;
  total: number;
  locale: string;
  labels: { showing: string; more: string; loading: string; error: string };
}) {
  const [extra, setExtra] = useState<BookCardData[]>([]);
  const [next, setNext] = useState(cursor);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const count = shown + extra.length;
  const remaining = Math.max(0, total - count);

  const more = () => {
    if (!next) return;
    setFailed(false);
    startTransition(async () => {
      try {
        const slice = await loadMoreBooks(params, next, pageSize);
        setExtra((prev) => [...prev, ...slice.books]);
        setNext(slice.nextCursor);
      } catch {
        setFailed(true);
      }
    });
  };

  return (
    <>
      <ul
        id={id}
        aria-labelledby={labelledBy}
        data-view="grid"
        className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-5 lg:grid-cols-[repeat(auto-fill,minmax(176px,1fr))] data-[view=list]:grid-cols-1!"
      >
        {children}
        {extra.map((book) => (
          <li key={book.slug}>
            <BookCard book={book} variant="listing" />
          </li>
        ))}
      </ul>

      {next && remaining > 0 && (
        <div className="mt-8 flex flex-col items-center gap-3 md:hidden">
          <p aria-live="polite" className="text-[14px] text-text-muted">
            {fill(labels.showing, { shown: listingNumber(count, locale), total: listingNumber(total, locale) })}
          </p>
          <button
            type="button"
            onClick={more}
            disabled={pending}
            aria-busy={pending}
            className="focus-field inline-flex min-h-12 w-full items-center justify-center rounded-[10px] border border-border-strong bg-bg-surface px-5 text-[15px] font-semibold text-brand hover:border-brand disabled:opacity-60"
          >
            {pending
              ? labels.loading
              : fill(labels.more, { count: listingNumber(Math.min(pageSize, remaining), locale) })}
          </button>
          {failed && (
            <p role="alert" className="text-[14px] text-danger">
              {labels.error}
            </p>
          )}
        </div>
      )}
    </>
  );
}
