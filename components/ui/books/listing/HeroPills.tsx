// components/ui/books/listing/HeroPills.tsx
//
// "Browse by …": a scrollable row of links on the navy hero — "All" first with
// the collection's total in gold, then every value with its count. The
// E-Books hero lists departments; the Physical Library catalog lists its
// Dewey classes. Presentational: the caller supplies each pill's href and
// whether it is the current one (marked aria-current).
//
// Links, not buttons: each is a real URL, works without JavaScript, and goes
// through FilterLink so a click dims the results while they load.

import { FilterLink } from "@/components/ui/books/ClientNavWrapper";
import { isKhmer } from "@/lib/home/layout";
import { listingNumber } from "@/lib/books/listing";

const PILL =
  "eb-pill focus-field inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 " +
  "text-[15px] font-semibold [--focus-color:var(--color-white)]";

export type HeroPill = {
  key: string;
  label: string;
  count: number;
  href: string;
  active: boolean;
};

export default function HeroPills({
  id,
  locale,
  label,
  all,
  pills,
}: {
  /** Id of the row's visible label (the list is labelled by it). */
  id: string;
  locale: string;
  label: string;
  all: { label: string; count: number | null; href: string; active: boolean };
  pills: HeroPill[];
}) {
  return (
    <div className="mt-6 flex flex-col gap-3 lg:mt-7 lg:flex-row lg:items-center lg:gap-4">
      <p id={id} className="eb-in shrink-0 text-[15px] font-medium text-white/85 [--eb-d:220ms] max-sm:sr-only">
        {label}
      </p>
      <ul
        aria-labelledby={id}
        className="-mx-[var(--page-gutter)] flex min-w-0 gap-2.5 overflow-x-auto px-[var(--page-gutter)] py-1.5 [scrollbar-width:none] lg:mx-0 lg:px-0.5"
      >
        <li className="eb-pill-in shrink-0 [--eb-i:0]">
          <FilterLink
            href={all.href}
            aria-current={all.active ? "true" : undefined}
            className={`${PILL} ${
              all.active
                ? "border-gold-200 bg-gold-200 text-plate hover:!text-plate"
                : "border-white/30 bg-white/5 text-white"
            }`}
          >
            {all.label}
            {all.count != null && (
              <span
                className={`eb-pill-count rounded-full px-2 py-0.5 text-[13px] tabular-nums ${
                  all.active ? "bg-plate/10 text-plate" : "bg-white/10 text-gold-200"
                }`}
              >
                {listingNumber(all.count, locale)}
              </span>
            )}
          </FilterLink>
        </li>
        {pills.map((p, i) => {
          const km = isKhmer(p.label);
          return (
            <li key={p.key} className="eb-pill-in shrink-0" style={{ ["--eb-i" as string]: Math.min(i + 1, 12) }}>
              <FilterLink
                href={p.href}
                aria-current={p.active ? "true" : undefined}
                className={`${PILL} ${
                  p.active ? "border-gold-200 bg-white/15 text-gold-200" : "border-white/30 bg-white/5 text-white"
                }`}
              >
                <span lang={km ? "km" : undefined} className={km ? "font-kh leading-[1.6]" : undefined}>
                  {p.label}
                </span>
                <span className="eb-pill-count rounded-full bg-white/10 px-2 py-0.5 text-[13px] tabular-nums text-white/85">
                  {listingNumber(p.count, locale)}
                </span>
              </FilterLink>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
