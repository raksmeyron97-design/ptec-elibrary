"use client";

import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpDown, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useClientNav } from "@/components/ui/books/ClientNavWrapper";
import { useFocusTrap } from "@/lib/hooks/useFocusTrap";
import { useMountTransition } from "@/lib/hooks/useMountTransition";

/** A sort choice and the listing URL it navigates to (built by the page). */
type SortOption = { value: string; label: string; href: string };

/**
 * Toolbar + bottom filter sheet below `lg`, where the desktop filter panel
 * is hidden — so a tablet reader can filter too. Shared by /books and
 * /catalogs.
 *
 * The toolbar sticks under the site's top bar: Filters (with the number of
 * active filters), the sort as a native select, and the page's own control at
 * the end (the grid/list toggle on /books, the availability switch on
 * /catalogs). From `lg` the panel and the results toolbar take over.
 *
 * The sheet holds the SAME sections as the desktop panel (the page passes
 * them in, keyed by its URL) plus the sort. Filters stay URL-driven: every selection navigates immediately
 * through ClientNavWrapper, so Back/Forward, bookmarks and "open a book and
 * return" all keep their state, and the sticky "Show N books" button reports
 * the count the server has just answered for. The sheet survives those
 * navigations because only searchParams change — this component keeps its
 * `open` state across server re-renders.
 */
export default function MobileFilterSheet({
  sections,
  toolbarEnd,
  activeCount,
  clearHref,
  countLabel,
  showLabel,
  sortOptions,
  activeSort,
  sortLabel,
}: {
  /** The listing's filter sections, keyed by the URL at the call site. */
  sections: ReactNode;
  /** The control at the end of the sticky toolbar. */
  toolbarEnd?: ReactNode;
  activeCount: number;
  /** Where Clear all navigates. */
  clearHref: string;
  /** Pre-resolved count text from the server page, so the sheet and the
   *  page state the same thing. Building it here instead would be a second
   *  place the "N of M" rule could drift. */
  countLabel: string;
  /** "Show N books" — the sheet's close button, with the page's count. */
  showLabel: string;
  sortOptions: SortOption[];
  activeSort: string;
  /** The sort select's label; defaults to the E-Books "Sort books". */
  sortLabel?: string;
}) {
  const t = useTranslations("books");
  const { navigate } = useClientNav();
  const sheetId = useId();
  const sortId = useId();
  const [open, setOpen] = useState(false);
  const sheet = useMountTransition(open);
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
  const sortHref = (value: string) => sortOptions.find((o) => o.value === value)?.href ?? sortOptions[0]?.href ?? "";

  return (
    <div className="lg:hidden">
      {/* ── Sticky toolbar ── */}
      <div className="under-topbar sticky top-[var(--ptec-sticky-top)] z-20 -mx-[var(--page-gutter)] mb-4 flex items-center gap-2 border-b border-divider bg-bg-body/95 px-[var(--page-gutter)] py-2.5 backdrop-blur-sm max-lg:backdrop-blur-none">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          // The sheet is unmounted when closed, so this reference resolves to
          // nothing in the resting state. `aria-expanded` still answers
          // `open`: that is a question about the control, not about the DOM.
          aria-controls={sheet.mounted ? sheetId : undefined}
          className="focus-field inline-flex min-h-11 shrink-0 items-center gap-2 rounded-[10px] border border-divider bg-bg-surface px-3.5 text-[15px] max-[25rem]:px-3 font-semibold text-text-heading"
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
          {sortLabel ?? t("sortGroupLabel")}
        </label>
        <span className="relative inline-flex min-w-0">
          {/* Decorative, and dropped below 400px: at 375 it cost the select the
              room to show "Newest". The chevron stays — it is what says "select". */}
          <ArrowUpDown aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted max-[25rem]:hidden" />
          <select
            id={sortId}
            value={activeSort}
            onChange={(e) => navigate(sortHref(e.target.value))}
            className="focus-field min-h-11 min-w-0 cursor-pointer appearance-none truncate rounded-[10px] border border-divider bg-bg-surface pl-8 pr-7 text-base font-medium max-[25rem]:pl-3 text-text-heading"
          >
            {sortOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
        </span>
        {toolbarEnd && <div className="ml-auto">{toolbarEnd}</div>}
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
                        onChange={() => navigate(o.href)}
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
            <div className="pt-2">{sections}</div>
          </div>

          <div className="flex shrink-0 items-center gap-2 border-t border-divider px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => navigate(clearHref)}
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
              {showLabel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
