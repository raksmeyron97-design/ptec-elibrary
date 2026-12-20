// components/ui/books/listing/DeptPills.tsx
//
// "Browse by department": a scrollable row of links on the navy hero, "All"
// first with the collection's total in gold, then every department with its
// count — whole-collection counts, so the row reads the same on every view.
// A pill picks ONE department (the filter panel is where several are
// combined); the pill of a selected department is marked aria-current.
//
// Links, not buttons: each is a real URL, works without JavaScript, and goes
// through FilterLink so a click dims the results while they load.

import { FilterLink } from "@/components/ui/books/ClientNavWrapper";
import { isKhmer } from "@/lib/home/layout";
import { listingHref, listingNumber, type ListingQuery } from "@/lib/books/listing";

const PILL =
  "eb-pill focus-field inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 " +
  "text-[15px] font-semibold [--focus-color:var(--color-white)]";

export default function DeptPills({
  basePath,
  query,
  locale,
  label,
  allLabel,
  total,
  departments,
}: {
  basePath: string;
  query: ListingQuery;
  locale: string;
  label: string;
  allLabel: string;
  total: number | null;
  departments: { name: string; count: number }[];
}) {
  const none = query.dept.length === 0;
  return (
    <div className="mt-6 flex flex-col gap-3 lg:mt-7 lg:flex-row lg:items-center lg:gap-4">
      <p id="eb-dept-label" className="eb-in shrink-0 text-[15px] font-medium text-white/85 [--eb-d:220ms] max-sm:sr-only">
        {label}
      </p>
      <ul
        aria-labelledby="eb-dept-label"
        className="-mx-[var(--page-gutter)] flex min-w-0 gap-2.5 overflow-x-auto px-[var(--page-gutter)] py-1.5 [scrollbar-width:none] lg:mx-0 lg:px-0.5"
      >
        <li className="eb-pill-in shrink-0 [--eb-i:0]">
          <FilterLink
            href={listingHref(basePath, query, { dept: [] })}
            aria-current={none ? "true" : undefined}
            className={`${PILL} ${
              none
                ? "border-gold-200 bg-gold-200 text-plate hover:!text-plate"
                : "border-white/30 bg-white/5 text-white"
            }`}
          >
            {allLabel}
            {total != null && (
              <span
                className={`eb-pill-count rounded-full px-2 py-0.5 text-[13px] tabular-nums ${
                  none ? "bg-plate/10 text-plate" : "bg-white/10 text-gold-200"
                }`}
              >
                {listingNumber(total, locale)}
              </span>
            )}
          </FilterLink>
        </li>
        {departments.map((d, i) => {
          const active = query.dept.includes(d.name);
          const km = isKhmer(d.name);
          return (
            <li key={d.name} className="eb-pill-in shrink-0" style={{ ["--eb-i" as string]: Math.min(i + 1, 12) }}>
              <FilterLink
                href={listingHref(basePath, query, { dept: [d.name] })}
                aria-current={active ? "true" : undefined}
                className={`${PILL} ${
                  active ? "border-gold-200 bg-white/15 text-gold-200" : "border-white/30 bg-white/5 text-white"
                }`}
              >
                <span lang={km ? "km" : undefined} className={km ? "font-kh leading-[1.6]" : undefined}>
                  {d.name}
                </span>
                <span className="eb-pill-count rounded-full bg-white/10 px-2 py-0.5 text-[13px] tabular-nums text-white/85">
                  {listingNumber(d.count, locale)}
                </span>
              </FilterLink>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
