// components/ui/books/listing/ResultsToolbar.tsx
//
// Above the results: "Showing 1–24", the result count as the section's H2
// ("1,963 books" — the number in navy serif, the noun in gold), the sort as a
// row of links (each a real URL, the current one marked aria-current) and the
// grid/list toggle where the listing has a list view (/books; /catalogs has
// none). From `lg`; below it the page's sticky bar (MobileFilterSheet) carries
// the sort.

import { FilterLink } from "@/components/ui/books/ClientNavWrapper";
import ViewToggle from "./ViewToggle";

/** A sort choice and the listing URL it links to (built by the page). */
export type SortOption = { value: string; label: string; href: string };

export default function ResultsToolbar({
  titleId = "eb-results-title",
  sortOptions,
  activeSort,
  showing,
  count,
  noun,
  km,
  sortLabel,
  viewLabels,
  resultsId,
}: {
  /** Id of the H2, which labels the results list. */
  titleId?: string;
  sortOptions: SortOption[];
  activeSort: string;
  /** "Showing 1–24", formatted; null when there is nothing to show. */
  showing: string | null;
  count: string;
  noun: string;
  km: boolean;
  sortLabel: string;
  /** The grid/list toggle's labels; omit for a listing with no list view. */
  viewLabels?: { label: string; grid: string; list: string };
  resultsId: string;
}) {
  return (
    // Sort and view live in the phone/tablet bar (MobileFilterSheet) below
    // lg, beside the filter panel's own breakpoint. Between lg and xl the
    // results column is too narrow for the count and the tabs side by side,
    // so the tabs take a row of their own there.
    <div className="mb-6 flex flex-col gap-4 border-b border-divider pb-5 xl:flex-row xl:items-end xl:justify-between">
      <div className="min-w-0">
        {showing && <p className="text-[14px] text-text-muted">{showing}</p>}
        <h2
          id={titleId}
          className={`font-record font-bold text-brand ${km ? "text-[26px] leading-[1.5]" : "text-[30px] leading-tight"}`}
        >
          <span className="tabular-nums">{count}</span>{" "}
          <span lang={km ? "km" : undefined} className={`text-accent-text ${km ? "font-kh" : ""}`}>
            {noun}
          </span>
        </h2>
      </div>
      <div className="hidden min-w-0 items-center gap-2 lg:flex">
        <nav aria-label={sortLabel} className="min-w-0 overflow-x-auto [scrollbar-width:none]">
          <ul className="flex gap-0.5 rounded-[10px] bg-paper p-1">
            {sortOptions.map((o) => {
              const current = o.value === activeSort;
              return (
                <li key={o.value} className="shrink-0">
                  <FilterLink
                    href={o.href}
                    aria-current={current ? "true" : undefined}
                    className={`eb-press focus-field flex min-h-11 items-center whitespace-nowrap rounded-[8px] px-3 text-[14px] font-medium lg:min-h-9 ${
                      current ? "bg-bg-surface text-brand shadow-sm" : "text-text-muted hover:text-text-heading"
                    }`}
                  >
                    {o.label}
                  </FilterLink>
                </li>
              );
            })}
          </ul>
        </nav>
        {viewLabels && (
          <ViewToggle target={resultsId} label={viewLabels.label} gridLabel={viewLabels.grid} listLabel={viewLabels.list} />
        )}
      </div>
    </div>
  );
}
