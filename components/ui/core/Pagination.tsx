import type { ReactNode } from "react";
import Form from "next/form";
import { useTranslations } from "next-intl";
import { FilterLink, RowsPerPageSelect } from "@/components/ui/books/ClientNavWrapper";

type PaginationProps = {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  /** The page's current parameters; an array repeats its parameter. */
  searchParams: Record<string, string | string[] | undefined>;
  basePath?: string; // e.g. "/books" or "/catalogs" — defaults to "/books"
  /**
   * When provided, renders a "Rows per page" selector wired to the URL. The
   * consuming page must read `pageSizeParam` (default "size") to take effect.
   */
  pageSizeOptions?: number[];
  pageSizeParam?: string;
  /**
   * URL parameter carrying the page number. Defaults to "page"; override it
   * when one screen paginates two independent tables, so paging one does not
   * reset the other (the Search Insights page uses "page" and "apage").
   */
  pageParam?: string;
  /**
   * "default" (every listing) or "bar": the E-Books listing's single light
   * bar — summary left, the stepper in the middle, rows per page right. Both
   * draw the same links, the same `rel`, the same `aria-current` and the same
   * jump strip; only the arrangement and the treatment differ.
   */
  variant?: "default" | "bar";
  /** How a number is written (Khmer numerals on /km/books). Defaults to plain digits. */
  formatNumber?: (n: number) => string;
  /** Replaces the "Showing X–Y of Z" sentence (the bar's bolded version). */
  summary?: ReactNode;
  /**
   * The bar with a "Go to page" field (the Physical Library catalog): rows
   * per page left, the stepper in the middle, the field right. The field is
   * a GET form, so it works without JavaScript, and it replaces the jump
   * strip — on a listing whose records are never indexed (catalogue records
   * are finding aids, lib/catalogs/indexability.ts) the strip's only job,
   * crawl depth, does not apply, and a reader types the page they want.
   * The results summary moves to the listing's own toolbar.
   */
  goTo?: boolean;
  /** 48px page buttons on a phone and 44px from `lg` (the journal pages), instead of 40px. */
  largeTargets?: boolean;
};

/** Build a href preserving existing filters, overriding the page param. */
function pageHref(
  searchParams: Record<string, string | string[] | undefined>,
  page: number,
  basePath: string,
  pageParam: string
): string {
  const p = new URLSearchParams();
  Object.entries(searchParams).forEach(([k, v]) => {
    if (k !== pageParam) for (const value of [v].flat()) if (value) p.append(k, value);
  });
  if (page > 1) p.set(pageParam, String(page));
  const qs = p.toString();
  return `${basePath}${qs ? `?${qs}` : ""}`;
}

/**
 * Compute the list of page numbers to render, inserting "…" gaps.
 * Always shows the first and last page plus a sibling window around the
 * current page. If a gap would hide exactly one page, that page number is
 * shown instead of an ellipsis (avoids a useless "…" standing in for one page).
 */
function pageRange(current: number, total: number): (number | "ellipsis")[] {
  const siblings = 1;
  // first + last + current + 2 siblings + 2 ellipses
  const maxSlots = siblings * 2 + 5;

  if (total <= maxSlots) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const start = Math.max(current - siblings, 1);
  const end = Math.min(current + siblings, total);

  // Show an ellipsis only when it would hide 2+ pages; otherwise the number.
  const showLeftEllipsis = start > 3;
  const showRightEllipsis = end < total - 2;

  const pages: (number | "ellipsis")[] = [1];

  if (showLeftEllipsis) {
    pages.push("ellipsis");
  } else {
    for (let i = 2; i < start; i++) pages.push(i);
  }

  for (let i = start; i <= end; i++) {
    if (i !== 1 && i !== total) pages.push(i);
  }

  if (showRightEllipsis) {
    pages.push("ellipsis");
  } else {
    for (let i = end + 1; i < total; i++) pages.push(i);
  }

  pages.push(total);
  return pages;
}

/**
 * Every Nth page, for the "Jump to page" strip.
 *
 * WHY this exists. `pageRange()` is a barbell: first, last, and ±1 around the
 * current page. That is the right shape for a human clicking through a
 * listing, and it is a dead end for a crawler. Measured on production
 * 2026-09-20, `/books` is 109 pages and page 1 links exactly two of them (2
 * and 109), so reaching page 55 costs ~55 clicks — SEO 4.0 measured the
 * deepest books at 48 clicks when the collection was smaller, and the tail
 * grows with the catalogue.
 *
 * A stride of 10 turns that into two hops plus a short walk: any page is
 * within ~5 clicks of a jump target, so the deepest book lands around 8
 * clicks from the homepage instead of 55.
 *
 * The LAST page is deliberately not repeated here — `pageRange()` always
 * renders it, and a duplicate link to the same URL in two navs on one page is
 * noise for a crawler and a repeated tab stop for a keyboard user.
 */
export function jumpPages(total: number, stride = 10): number[] {
  if (!Number.isFinite(total) || total < 1 || stride < 1) return [];
  const out: number[] = [];
  for (let p = stride; p < total; p += stride) out.push(p);
  return out;
}

/** Below this the barbell already reaches everything; the strip would be noise. */
const JUMP_STRIP_MIN_PAGES = 20;

const ChevronLeftIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 18l-6-6 6-6" />
  </svg>
);

const ChevronRightIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 18l6-6-6-6" />
  </svg>
);

// ── Shared control styles ─────────────────────────────────────────────────
const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-bg-app";

const interactive =
  `border border-divider bg-bg-surface text-text-body transition-all duration-150 hover:border-brand hover:bg-brand/5 hover:text-brand active:scale-[0.96] ${focusRing}`;

const disabled =
  "border border-divider text-text-muted opacity-50 cursor-not-allowed";

export default function Pagination({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  searchParams,
  basePath = "/books",
  pageSizeOptions,
  pageSizeParam = "size",
  pageParam = "page",
  variant = "default",
  formatNumber = String,
  summary,
  goTo = false,
  largeTargets = false,
}: PaginationProps) {
  // useTranslations works in both Server and Client components — Pagination is
  // consumed from both (listing pages are RSC, admin UsersClient is client).
  const t = useTranslations("pagination");
  const showRowsPerPage = !!pageSizeOptions?.length;

  // Nothing to page through and no size selector to show → render nothing.
  if (totalPages <= 1 && !showRowsPerPage) return null;

  // Clamp to a valid range so out-of-bounds ?page= values render sanely.
  const page = Math.min(Math.max(1, currentPage), Math.max(1, totalPages));

  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalItems);

  const hasPrev = page > 1;
  const hasNext = page < totalPages;
  const pages = pageRange(page, totalPages);

  const prevHref = pageHref(searchParams, page - 1, basePath, pageParam);
  const nextHref = pageHref(searchParams, page + 1, basePath, pageParam);

  const square = largeTargets ? "size-12 lg:size-11" : "h-10 w-10";
  const numbered = largeTargets ? "h-12 min-w-12 lg:h-11 lg:min-w-11" : "h-10 min-w-10";

  const jumpStrip = totalPages > JUMP_STRIP_MIN_PAGES && (
    <nav
      aria-label={t("jumpToPage")}
      className="mt-3 flex w-full flex-wrap items-center justify-center gap-1.5 border-t border-divider pt-3"
    >
      <span className="mr-1 text-[12px] font-semibold text-text-muted">{t("jumpToPage")}</span>
      {jumpPages(totalPages).map((p) => (
        <FilterLink
          key={`jump-${p}`}
          href={pageHref(searchParams, p, basePath, pageParam)}
          aria-label={t("goToPage", { page: p })}
          aria-current={p === page ? "page" : undefined}
          className={`inline-flex h-8 min-w-8 items-center justify-center rounded-[8px] px-2 text-[12.5px] font-medium tabular-nums ${interactive}`}
        >
          {formatNumber(p)}
        </FilterLink>
      ))}
    </nav>
  );

  if (variant === "bar") {
    const step =
      "inline-flex size-11 items-center justify-center rounded-[10px] transition-[background-color,color,transform] duration-150 lg:size-10";
    const live = `${step} border border-divider bg-bg-surface text-text-body hover:border-brand hover:text-brand active:scale-[0.93] ${focusRing}`;
    const dead = `${step} border border-divider text-text-muted opacity-50 cursor-not-allowed`;
    const rows = showRowsPerPage && (
      <RowsPerPageSelect
        value={pageSize}
        options={pageSizeOptions!}
        optionLabels={pageSizeOptions!.map(formatNumber)}
        param={pageSizeParam}
        basePath={basePath}
        id="pagination-rows-per-page"
        label={t("rowsPerPage")}
      />
    );
    return (
      <nav aria-label={t("paginationLabel")} className="mt-10" data-results-total={goTo ? totalItems : undefined}>
        <div className="flex flex-col items-center gap-4 rounded-[14px] border border-divider bg-paper px-4 py-3 md:flex-row md:justify-between">
          {goTo ? (
            <div className="md:min-w-[200px]">{rows}</div>
          ) : (
            <p className="text-[14px] text-text-muted tabular-nums" aria-live="polite" data-results-total={totalItems}>
              {summary ?? t("showing", { from, to, total: totalItems })}
            </p>
          )}
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              {hasPrev ? (
                <FilterLink href={prevHref} rel="prev" className={live} aria-label={t("previousPage")}>
                  <ChevronLeftIcon />
                </FilterLink>
              ) : (
                <span aria-disabled="true" className={dead}>
                  <ChevronLeftIcon />
                </span>
              )}
              <span className="px-2 text-[14px] text-text-muted tabular-nums sm:hidden">
                {t("pageOf", { page: formatNumber(page), total: formatNumber(totalPages) })}
              </span>
              <div className="hidden items-center gap-1 sm:flex">
                {pages.map((p, i) =>
                  p === "ellipsis" ? (
                    <span key={`ellipsis-${i}`} aria-hidden="true" className="inline-flex w-7 justify-center text-text-muted">
                      …
                    </span>
                  ) : p === page ? (
                    <span
                      key={p}
                      aria-current="page"
                      aria-label={t("currentPage", { page: p })}
                      className="inline-flex h-11 min-w-11 items-center justify-center rounded-[10px] bg-brand px-3 text-[14px] font-semibold tabular-nums text-brand-contrast shadow-[0_6px_16px_-6px_color-mix(in_srgb,var(--ptec-brand)_70%,transparent)] lg:h-10 lg:min-w-10"
                    >
                      {formatNumber(p)}
                    </span>
                  ) : (
                    <FilterLink
                      key={p}
                      href={pageHref(searchParams, p, basePath, pageParam)}
                      aria-label={t("goToPage", { page: p })}
                      className={`inline-flex h-11 min-w-11 items-center justify-center rounded-[10px] px-3 text-[14px] font-medium tabular-nums text-text-body transition-[background-color,color,transform] duration-150 hover:bg-bg-surface hover:text-brand active:scale-[0.93] lg:h-10 lg:min-w-10 ${focusRing}`}
                    >
                      {formatNumber(p)}
                    </FilterLink>
                  )
                )}
              </div>
              {hasNext ? (
                <FilterLink href={nextHref} rel="next" className={live} aria-label={t("nextPage")}>
                  <ChevronRightIcon />
                </FilterLink>
              ) : (
                <span aria-disabled="true" className={dead}>
                  <ChevronRightIcon />
                </span>
              )}
            </div>
          )}
          {goTo ? (
            totalPages > 1 ? (
              <Form action={basePath} className="flex items-center gap-2 md:min-w-[200px] md:justify-end">
                {Object.entries(searchParams).map(([k, v]) =>
                  k === pageParam
                    ? null
                    : [v].flat().map((value) => (value ? <input key={`${k}-${value}`} type="hidden" name={k} value={value} /> : null)),
                )}
                <label htmlFor="pagination-go-to" className="whitespace-nowrap text-[14px] text-text-muted">
                  {t("goToLabel")}
                </label>
                <input
                  id="pagination-go-to"
                  name={pageParam}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={totalPages}
                  defaultValue={page}
                  required
                  className="focus-field h-11 w-[72px] rounded-[10px] border border-divider bg-bg-surface px-2 text-center text-base tabular-nums text-text-heading lg:h-10 lg:text-[14px]"
                />
                <button
                  type="submit"
                  className={`inline-flex h-11 items-center rounded-[10px] px-3.5 text-[14px] font-semibold lg:h-10 ${interactive}`}
                >
                  {t("goSubmit")}
                </button>
              </Form>
            ) : (
              <span className="hidden md:block md:min-w-[200px]" />
            )
          ) : (
            rows
          )}
        </div>
        {!goTo && jumpStrip}
      </nav>
    );
  }

  return (
    <nav
      aria-label={t("paginationLabel")}
      className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-divider pt-7 sm:flex-row"
    >
      {/* Left cluster: rows-per-page selector + results summary */}
      <div className="flex flex-col items-center gap-3 sm:flex-row sm:gap-5">
        {showRowsPerPage && (
          <RowsPerPageSelect
            value={pageSize}
            options={pageSizeOptions!}
            param={pageSizeParam}
            basePath={basePath}
            id="pagination-rows-per-page"
            label={t("rowsPerPage")}
          />
        )}
        {/* data-results-total: the listing's count as a machine-readable fact,
            so a stale copy of a listing can be told from a fresh one without
            parsing the sentence (scripts/seo-check.ts, AUDIT F1). */}
        <p className="text-[13.5px] text-text-muted tabular-nums" aria-live="polite" data-results-total={totalItems}>
          {t("showing", { from, to, total: totalItems })}
        </p>
      </div>

      {/* Page controls */}
      {totalPages > 1 && (
      <div className="flex items-center gap-1.5">
        {/* Prev */}
        {hasPrev ? (
          <FilterLink
            href={prevHref}
            rel="prev"
            className={`inline-flex ${square} items-center justify-center rounded-[10px] ${interactive}`}
            aria-label={t("previousPage")}
          >
            <ChevronLeftIcon />
          </FilterLink>
        ) : (
          <span
            aria-disabled="true"
            className={`inline-flex ${square} items-center justify-center rounded-[10px] ${disabled}`}
          >
            <ChevronLeftIcon />
          </span>
        )}

        {/* Compact current/total indicator — mobile only */}
        <span className="px-2 text-[13.5px] text-text-muted tabular-nums sm:hidden">
          {t("pageOf", { page, total: totalPages })}
        </span>

        {/* Numbered pages — sm and up */}
        <div className="hidden items-center gap-1.5 sm:flex">
          {pages.map((p, i) =>
            p === "ellipsis" ? (
              <span
                key={`ellipsis-${i}`}
                aria-hidden="true"
                className="inline-flex h-10 w-10 items-center justify-center text-text-muted"
              >
                …
              </span>
            ) : p === page ? (
              <span
                key={p}
                aria-current="page"
                aria-label={t("currentPage", { page: p })}
                className={`inline-flex ${numbered} items-center justify-center rounded-[10px] bg-brand px-3 text-[13.5px] font-semibold tabular-nums text-brand-contrast shadow-sm shadow-brand/25`}
              >
                {p}
              </span>
            ) : (
              <FilterLink
                key={p}
                href={pageHref(searchParams, p, basePath, pageParam)}
                aria-label={t("goToPage", { page: p })}
                className={`inline-flex ${numbered} items-center justify-center rounded-[10px] px-3 text-[13.5px] font-medium tabular-nums ${interactive}`}
              >
                {p}
              </FilterLink>
            )
          )}
        </div>

        {/* Next */}
        {hasNext ? (
          <FilterLink
            href={nextHref}
            rel="next"
            className={`inline-flex ${square} items-center justify-center rounded-[10px] ${interactive}`}
            aria-label={t("nextPage")}
          >
            <ChevronRightIcon />
          </FilterLink>
        ) : (
          <span
            aria-disabled="true"
            className={`inline-flex ${square} items-center justify-center rounded-[10px] ${disabled}`}
          >
            <ChevronRightIcon />
          </span>
        )}
      </div>
      )}

      {/* A crawlable index over the whole range. Its own <nav> with its own
          label: it is a different affordance from the page stepper above,
          and a screen-reader user tabbing past "Pagination" should be told
          what this second group of links is. */}
      {jumpStrip}
    </nav>
  );
}
