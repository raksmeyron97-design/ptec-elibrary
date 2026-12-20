"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpDown, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useClientNav } from "@/components/ui/books/ClientNavWrapper";
import { useFocusTrap } from "@/lib/hooks/useFocusTrap";
import { useMountTransition } from "@/lib/hooks/useMountTransition";
import FilterSections, { type FilterLabels, type FilterModel } from "@/components/ui/books/listing/FilterSections";
import ViewToggle from "@/components/ui/books/listing/ViewToggle";
import { activeFilterCount, listingHref, listingNumber, type ListingQuery } from "@/lib/books/listing";

type SortOption = { value: string; label: string };

/**
 * Toolbar + bottom filter sheet for /books below `lg`, where the desktop
 * filter panel is hidden — so a tablet reader can filter too.
 *
 * The toolbar sticks under the site's top bar: Filters (with the number of
 * active filters), the sort as a native select, and the grid/list toggle.
 * From `lg` the panel and the results toolbar take over all three.
 *
 * The sheet holds the SAME sections as the desktop panel (FilterSections) plus
 * the sort. Filters stay URL-driven: every selection navigates immediately
 * through ClientNavWrapper, so Back/Forward, bookmarks and "open a book and
 * return" all keep their state, and the sticky "Show N books" button reports
 * the count the server has just answered for. The sheet survives those
 * navigations because only searchParams change — this component keeps its
 * `open` state across server re-renders.
 */
export default function MobileFilterSheet({
  basePath,
  query,
  model,
  labels,
  locale,
  total,
  countLabel,
  sortOptions,
  activeSort,
  resultsId,
}: {
  basePath: string;
  query: ListingQuery;
  model: FilterModel;
  labels: FilterLabels;
  locale: string;
  /** Exact DB count for the active filters. */
  total: number;
  /** Pre-resolved count text from the server page, so the sheet and the
   *  page state the same thing. Building it here instead would be a second
   *  place the "N of M" rule could drift. */
  countLabel: string;
  sortOptions: SortOption[];
  activeSort: string;
  resultsId: string;
}) {
  const t = useTranslations("books");
  const { navigate } = useClientNav();
  const sheetId = useId();
  const sortId = useId();
  const [open, setOpen] = useState(false);
  const sheet = useMountTransition(open);
  const activeCount = activeFilterCount(query);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  const trapRef = useFocusTrap<HTMLDivElement>(open && sheet.mounted);
  const sortHref = (value: string) => listingHref(basePath, query, { sort: value === "newest" ? null : value });
  const key = listingHref(basePath, query, { page: query.page ?? null });

  return (
    <div className="lg:hidden">
      {/* ── Sticky toolbar ── */}
      <div className="sticky top-[var(--ptec-sticky-top)] z-20 -mx-[var(--page-gutter)] mb-4 flex items-center gap-2 border-b border-divider bg-bg-body/95 px-[var(--page-gutter)] py-2.5 backdrop-blur-sm max-lg:backdrop-blur-none">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          // The sheet is unmounted when closed, so this reference resolves to
          // nothing in the resting state. `aria-expanded` still answers
          // `open`: that is a question about the control, not about the DOM.
          aria-controls={sheet.mounted ? sheetId : undefined}
          className="focus-field inline-flex min-h-11 shrink-0 items-center gap-2 rounded-[10px] border border-divider bg-bg-surface px-3.5 text-[15px] font-semibold text-text-heading"
        >
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          {t("filtersAction")}
          {activeCount > 0 && (
            <span
              aria-label={t("activeFilterCount", { count: activeCount })}
              className="flex size-5 items-center justify-center rounded-full bg-brand text-[11px] font-bold leading-none text-brand-contrast"
            >
              {activeCount}
            </span>
          )}
        </button>
        <label htmlFor={sortId} className="sr-only">
          {t("sortGroupLabel")}
        </label>
        <span className="relative inline-flex min-w-0">
          <ArrowUpDown aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
          <select
            id={sortId}
            value={activeSort}
            onChange={(e) => navigate(sortHref(e.target.value))}
            className="focus-field min-h-11 min-w-0 cursor-pointer appearance-none truncate rounded-[10px] border border-divider bg-bg-surface pl-9 pr-8 text-base font-medium text-text-heading"
          >
            {sortOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
        </span>
        <div className="ml-auto">
          <ViewToggle target={resultsId} label={t("viewLabel")} gridLabel={t("viewGrid")} listLabel={t("viewList")} />
        </div>
      </div>

      {/* ── Overlay ── */}
      {sheet.mounted && (
        <div
          onClick={close}
          aria-hidden="true"
          className="fixed inset-0 z-[60] bg-slate-950/45 backdrop-blur-[2px] transition-opacity duration-200 ease-out motion-reduce:transition-none"
          style={{ opacity: sheet.shown ? 1 : 0 }}
        />
      )}

      {/* ── Bottom sheet ── */}
      {sheet.mounted && (
        <div
          id={sheetId}
          ref={trapRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${sheetId}-title`}
          inert={!open}
          tabIndex={-1}
          className="fixed inset-x-0 bottom-0 z-[70] flex max-h-[88dvh] flex-col rounded-t-2xl border-t border-divider bg-bg-surface shadow-[0_-10px_32px_rgba(0,0,0,0.18)] outline-none transition-transform duration-[240ms] ease-out motion-reduce:transition-none"
          style={{ transform: sheet.shown ? "translateY(0)" : "translateY(100%)" }}
        >
          <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-divider" />
          <div className="flex shrink-0 items-center gap-2 border-b border-divider px-5 py-3">
            <h2 id={`${sheetId}-title`} className="font-record text-[22px] font-bold text-text-heading">
              {t("filtersAction")}
            </h2>
            {activeCount > 0 && (
              <span
                aria-label={t("activeFilterCount", { count: activeCount })}
                className="flex size-6 items-center justify-center rounded-full bg-brand text-[12px] font-bold text-brand-contrast"
              >
                {activeCount}
              </span>
            )}
            <button
              type="button"
              onClick={close}
              aria-label={t("done")}
              className="focus-field ml-auto flex size-11 items-center justify-center rounded-[10px] text-text-heading hover:bg-paper"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 pb-4">
            {/* The live count, so each tap's effect is heard and seen without
                closing the sheet. */}
            <p aria-live="polite" className="pt-3 text-[14px] text-text-muted">
              {countLabel}
            </p>
            <fieldset className="border-b border-divider py-4">
              <legend className="mb-2 text-[15px] font-semibold text-text-heading">{t("sheetSortBy")}</legend>
              <div className="flex flex-wrap gap-1 rounded-[10px] bg-paper p-1">
                {sortOptions.map((o) => {
                  const checked = o.value === activeSort;
                  return (
                    <label
                      key={o.value}
                      className={`eb-press relative flex min-h-11 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-[8px] px-3 text-[14px] font-medium ${
                        checked ? "bg-bg-surface text-text-heading shadow-sm" : "text-text-muted"
                      }`}
                    >
                      <input
                        type="radio"
                        name="sort"
                        value={o.value}
                        checked={checked}
                        onChange={() => navigate(sortHref(o.value))}
                        className="peer sr-only"
                      />
                      <span className="rounded-[6px] px-1 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">
                        {o.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="pt-2">
              <FilterSections key={key} basePath={basePath} query={query} model={model} labels={labels} locale={locale} idPrefix="eb-sheet" />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 border-t border-divider px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() =>
                navigate(listingHref(basePath, query, { dept: [], language: null, format: null, added: null, rating: null }))
              }
              disabled={activeCount === 0}
              className="focus-field flex min-h-12 items-center justify-center rounded-[10px] border border-divider px-5 text-[15px] font-semibold text-text-heading hover:bg-paper disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t("clearAll")}
            </button>
            <button
              type="button"
              onClick={close}
              className="focus-field flex min-h-12 flex-1 items-center justify-center rounded-[10px] bg-brand px-4 text-[15px] font-semibold text-brand-contrast hover:bg-brand-hover"
            >
              {t("sheetShow", { count: total, n: listingNumber(total, locale) })}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
