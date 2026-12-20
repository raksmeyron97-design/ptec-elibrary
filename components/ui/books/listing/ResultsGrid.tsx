"use client";

// components/ui/books/listing/ResultsGrid.tsx
//
// The results list, plus the phone's "Show 24 more" — shared by /books and
// /catalogs.
//
// The first page arrives server-rendered as `children` (so it is in the HTML,
// crawlable, and needs no JavaScript). Below `md` the numbered pagination is
// replaced by a button that appends the next slice in place — the pagination
// links stay in the document for crawlers and for wider screens. The slice
// comes from the listing's own source:
//
//   books    the existing load-more action (keyset pagination,
//            lib/books-data.ts), drawn as BookCards;
//   catalog  the catalog page's action for the next numbered page (the same
//            cached query the page renders), drawn as PhysicalCards, with a
//            progress line under the button.
//
// `data-view` is written by ViewToggle; the listing card restyles from it.

import { useState, useTransition, type ReactNode } from "react";
import BookCard from "@/components/ui/books/BookCard";
import { loadMoreBooks } from "@/app/actions/books";
import type { BookCursor, BooksListParams } from "@/lib/books-data";
import type { BookCardData } from "@/lib/books/card-data";
import { listingNumber } from "@/lib/books/listing";
import type { PhysicalCardData } from "@/lib/catalogs/card-data";
import PhysicalCard, { type PhysicalCardLabels } from "./PhysicalCard";

/** Where the next slice comes from. */
export type ResultsSource =
  | {
      kind: "books";
      params: BooksListParams;
      /** Where the next slice starts; null when the first page is the last. */
      cursor: BookCursor | null;
    }
  | {
      kind: "catalog";
      /** The page action: the records of numbered page `page`. */
      load: (page: number) => Promise<PhysicalCardData[]>;
      /** The page the server rendered. */
      page: number;
      cardLabels: PhysicalCardLabels;
    };

/** The grid's columns: the E-Books grid, or the catalog's 2/3/4/3/4/5. */
const GRID = {
  books:
    "grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-5 lg:grid-cols-[repeat(auto-fill,minmax(176px,1fr))] data-[view=list]:grid-cols-1!",
  catalog:
    "grid grid-cols-2 gap-x-2.5 gap-y-4 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-5 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 min-[84rem]:grid-cols-5",
} as const;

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
  source,
  after,
  pageSize,
  shown,
  total,
  locale,
  labels,
}: {
  id: string;
  labelledBy: string;
  children: ReactNode;
  source: ResultsSource;
  /** Drawn after every card, in the grid (the catalog's borrowing tile). */
  after?: ReactNode;
  pageSize: number;
  /** Cards already on the page (the server-rendered first page). */
  shown: number;
  total: number;
  locale: string;
  labels: { showing: string; more: string; loading: string; error: string };
}) {
  const [extra, setExtra] = useState<BookCardData[]>([]);
  const [records, setRecords] = useState<PhysicalCardData[]>([]);
  const [next, setNext] = useState<BookCursor | number | null>(
    source.kind === "books" ? source.cursor : shown < total ? source.page + 1 : null,
  );
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const count = shown + extra.length + records.length;
  const remaining = Math.max(0, total - count);

  const more = () => {
    if (!next) return;
    setFailed(false);
    startTransition(async () => {
      try {
        if (source.kind === "books") {
          const slice = await loadMoreBooks(source.params, next as BookCursor, pageSize);
          setExtra((prev) => [...prev, ...slice.books]);
          setNext(slice.nextCursor);
        } else {
          const page = next as number;
          const slice = await source.load(page);
          setRecords((prev) => [...prev, ...slice]);
          setNext(slice.length > 0 && shown + records.length + slice.length < total ? page + 1 : null);
        }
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
        className={GRID[source.kind]}
      >
        {children}
        {extra.map((book) => (
          <li key={book.slug}>
            <BookCard book={book} variant="listing" />
          </li>
        ))}
        {source.kind === "catalog" &&
          records.map((record) => (
            <li key={record.slug}>
              <PhysicalCard record={record} locale={locale} labels={source.cardLabels} />
            </li>
          ))}
        {after}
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
          {source.kind === "catalog" && (
            <div aria-hidden className="h-1 w-full max-w-[240px] overflow-hidden rounded-full bg-divider">
              <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (count / Math.max(1, total)) * 100)}%` }} />
            </div>
          )}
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
