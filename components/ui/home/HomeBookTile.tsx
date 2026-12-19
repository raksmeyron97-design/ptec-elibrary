// components/ui/home/HomeBookTile.tsx
//
// One book on a homepage shelf: the cover (lifts 6px on hover), the title,
// the author and one line of meta. No directive on purpose — the public shelf
// renders it on the server and the signed-in "Continue reading" swap in the
// browser, and both must draw the same tile.

import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import SmartBookCover from "@/components/ui/books/SmartBookCover";
import type { BookCardData } from "@/lib/books/card-data";
import { isKhmer } from "@/lib/home/layout";

/** Shelf row: a snap strip of 148px covers on phones, 3 across from sm, 6 from lg. */
export const SHELF_ROW =
  "-mx-[var(--page-gutter)] flex snap-x gap-4 overflow-x-auto px-[var(--page-gutter)] scroll-px-[var(--page-gutter)] pb-2 pt-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-x-6 sm:gap-y-8 sm:overflow-visible sm:px-0 lg:grid-cols-6";
export const SHELF_ITEM = "w-[148px] shrink-0 snap-start sm:w-auto";

export default function HomeBookTile({
  book,
  meta,
  progress,
}: {
  book: BookCardData;
  /** One line under the author — views, or how far the reader has got. */
  meta?: ReactNode;
  /** 0–100: draws a reading-progress rule under the cover. */
  progress?: number;
}) {
  const km = isKhmer(book.title);
  return (
    <Link href={`/books/${book.slug}`} prefetch={false} className="hm-lift group block no-underline">
      <div className="hm-cover relative aspect-[2/3] overflow-clip rounded-lg bg-bg-surface shadow-[0_2px_10px_rgb(11_21_48/0.08)] ring-1 ring-divider">
        <SmartBookCover
          coverUrl={book.coverUrl}
          title={book.title}
          author={book.author}
          category={book.category || book.department}
          seed={book.slug}
          variant="card"
          // Slot widths: 148px phone strip, a third of the container from sm,
          // a sixth from lg (≈205px at 1440).
          sizes="(max-width: 639px) 148px, (max-width: 1023px) 300px, 210px"
        />
      </div>
      {progress !== undefined && (
        <div className="mt-2 h-1 overflow-clip rounded-full bg-divider">
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
      )}
      <p
        lang={km ? "km" : undefined}
        className={`about-wrap mt-3 line-clamp-2 text-[15px] font-semibold text-text-heading group-hover:text-brand ${
          km ? "font-kh leading-[1.6]" : "leading-[1.35]"
        }`}
      >
        {book.title}
      </p>
      {book.author && (
        <p lang={isKhmer(book.author) ? "km" : undefined} className="mt-1 truncate text-[13px] text-text-muted">
          {book.author}
        </p>
      )}
      {meta && <p className="mt-1 text-[13px] text-text-muted">{meta}</p>}
    </Link>
  );
}
