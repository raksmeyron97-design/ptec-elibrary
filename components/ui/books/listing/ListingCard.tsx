// components/ui/books/listing/ListingCard.tsx
//
// The listing card shared by the E-Books grid (/books, through BookCard's
// "listing" variant) and the Physical Library grid (/catalogs, the
// "physical" variant). One shell — the inset cover, the title, the body and
// the full-width action — so both grids hover, focus, press and rise the same
// way: every one of those states lives in listing-motion.css (.eb-card and
// its parts), not in utilities here, because a utility sits in a later layer
// and would silently beat it.
//
// No hooks and no "use client": BookCard (a client component) renders it,
// and so does the catalog page on the server. The whole card is one link;
// the action at the bottom is a <span> inside it, the affordance rather than
// a second target.

import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";

export default function ListingCard({
  href,
  variant,
  cover,
  overlays,
  title,
  titleLang,
  children,
  action,
}: {
  href: string;
  /** "digital" follows the results' `data-view="list"`; "physical" has no list view. */
  variant: "digital" | "physical";
  /** The cover (SmartBookCover), filling the 3:4 slot. */
  cover: ReactNode;
  /** Badges positioned over the cover. */
  overlays?: ReactNode;
  title: string;
  titleLang?: "km";
  /** Everything between the title and the action (byline, status, call number…). */
  children: ReactNode;
  /** The action's text ("View", "Details"). */
  action: string;
}) {
  const digital = variant === "digital";
  const km = titleLang === "km";
  return (
    <article
      className={`eb-card group relative flex h-full flex-col rounded-xl border bg-bg-surface ${
        digital ? "p-2 in-data-[view=list]:flex-row in-data-[view=list]:gap-4" : "p-1.5 sm:p-2"
      }`}
    >
      <Link
        href={href}
        // A grid of cards would otherwise fire one RSC prefetch per card on
        // viewport entry — a request storm on listing pages.
        prefetch={false}
        // The focus ring is drawn on the card (.eb-card:has(:focus-visible)),
        // so the link draws none — one indicator per component.
        className={`flex h-full flex-col rounded-[10px] focus-visible:outline-none ${
          digital ? "in-data-[view=list]:flex-row in-data-[view=list]:gap-4" : ""
        }`}
      >
        <div
          className={`eb-cover relative aspect-[3/4] w-full shrink-0 overflow-hidden rounded-lg bg-paper ${
            digital ? "in-data-[view=list]:w-[104px] sm:in-data-[view=list]:w-[120px]" : ""
          }`}
        >
          {cover}
          {overlays}
        </div>

        <div
          className={`flex min-w-0 flex-1 flex-col ${
            digital ? "px-1.5 pb-1 pt-3 in-data-[view=list]:pt-1" : "px-1 pb-1 pt-2.5 sm:px-1.5 sm:pt-3"
          }`}
        >
          <h3
            lang={titleLang}
            className={`eb-title line-clamp-2 font-semibold ${digital ? "text-[15px]" : "text-[14px] sm:text-[15px]"} ${
              km || !digital ? "min-h-[3.5em] font-kh leading-[1.75]" : "min-h-[2.8em] leading-[1.4]"
            } ${digital ? "in-data-[view=list]:min-h-0" : ""}`}
          >
            {title}
          </h3>
          {children}
          <span
            className={`eb-view flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border text-[14px] font-semibold ${
              digital ? "in-data-[view=list]:w-auto in-data-[view=list]:self-start in-data-[view=list]:px-5" : "mt-3"
            }`}
          >
            {action}
            <svg
              className="eb-view-arrow size-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              strokeLinecap="round"
              aria-hidden
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </span>
        </div>
      </Link>
    </article>
  );
}
