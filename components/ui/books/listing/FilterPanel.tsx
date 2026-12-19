// components/ui/books/listing/FilterPanel.tsx
//
// The sticky filter card beside the results, from `lg`. A labelled <aside>:
// header (icon tile, "Filters", Clear all), the shared FilterSections, and a
// note in place of a Format filter — every book here is a PDF, so a format
// choice would be a control that changes nothing.

import { SlidersHorizontal } from "lucide-react";
import { FilterLink } from "@/components/ui/books/ClientNavWrapper";
import FilterSections, { type FilterLabels, type FilterModel } from "./FilterSections";
import { activeFilterCount, listingHref, type ListingQuery } from "@/lib/books/listing";

export default function FilterPanel({
  basePath,
  query,
  model,
  labels,
  locale,
  title,
  asideLabel,
  clearAll,
  pdfNote,
}: {
  basePath: string;
  query: ListingQuery;
  model: FilterModel;
  labels: FilterLabels;
  locale: string;
  title: string;
  asideLabel: string;
  clearAll: string;
  pdfNote: string;
}) {
  const active = activeFilterCount(query);
  // Keyed by the URL: a navigation from anywhere redraws the controls from it.
  const key = listingHref(basePath, query, { page: query.page ?? null });
  return (
    <aside
      aria-label={asideLabel}
      className="eb-panel-in sticky top-[calc(var(--ptec-sticky-top)+24px)] hidden max-h-[calc(100dvh-var(--ptec-sticky-top)-48px)] self-start overflow-y-auto overscroll-contain rounded-2xl border border-divider bg-bg-surface p-5 shadow-[0_10px_30px_-18px_rgb(15_23_42/0.25)] [scrollbar-width:thin] lg:block"
    >
      <div className="mb-3 flex items-center gap-3 border-b border-divider pb-4">
        <span aria-hidden className="flex size-9 items-center justify-center rounded-[10px] bg-surface-brand-soft text-brand">
          <SlidersHorizontal className="size-[18px]" />
        </span>
        <h2 className="text-[18px] font-semibold text-text-heading">{title}</h2>
        {active > 0 ? (
          <FilterLink
            href={listingHref(basePath, query, { dept: [], language: null, format: null, added: null, rating: null })}
            className="focus-field ml-auto inline-flex min-h-9 items-center rounded-[8px] px-2 text-[14px] font-semibold text-brand hover:underline"
          >
            {clearAll}
          </FilterLink>
        ) : (
          <button
            type="button"
            disabled
            className="ml-auto inline-flex min-h-9 cursor-not-allowed items-center px-2 text-[14px] text-text-muted"
          >
            {clearAll}
          </button>
        )}
      </div>

      <FilterSections key={key} basePath={basePath} query={query} model={model} labels={labels} locale={locale} idPrefix="eb-panel" />

      <p className="mt-2 flex items-center gap-2 border-t border-divider pt-4 text-[13px] text-text-muted">
        <span className="rounded-[5px] bg-gold-50 px-1.5 py-0.5 text-[11px] font-bold text-gold-800 dark:bg-accent/15 dark:text-accent-text">
          PDF
        </span>
        {pdfNote}
      </p>
    </aside>
  );
}
