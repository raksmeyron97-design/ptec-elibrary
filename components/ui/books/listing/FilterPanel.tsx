// components/ui/books/listing/FilterPanel.tsx
//
// The sticky filter card beside the results, from `lg`, shared by /books and
// /catalogs. A labelled <aside>: header (icon tile, "Filters", Clear all) and
// the listing's own sections as children — FilterSections plus the PDF note
// on /books, CatalogFilterSections on /catalogs.

import type { ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { FilterLink } from "@/components/ui/books/ClientNavWrapper";

export default function FilterPanel({
  title,
  asideLabel,
  clearAll,
  clearHref,
  children,
}: {
  title: string;
  asideLabel: string;
  clearAll: string;
  /** Where Clear all goes; null when no filter is active (the control is shown disabled). */
  clearHref: string | null;
  children: ReactNode;
}) {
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
        {clearHref ? (
          <FilterLink
            href={clearHref}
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

      {children}
    </aside>
  );
}
