"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, usePathname } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Search, X, ChevronDown } from "lucide-react";
import type { PathLevelFilter, PathSortOption } from "@/lib/learning-paths/filter";
import { VALID_LEVELS, VALID_SORTS } from "@/lib/learning-paths/filter";

interface PathsFilterBarProps {
  currentLevel: PathLevelFilter;
  currentQuery: string;
  currentSort: PathSortOption;
  currentSubject: string;
  /** Every subject in the collection; the select is offered only for two or more. */
  subjects: string[];
  totalCount: number;
  filteredCount: number;
}

/**
 * The catalogue's one toolbar: search, level, subject, sort — then a single
 * muted count line. Every control writes the URL (`q`, `level`, `subject`,
 * `sort`), which the server page reads, so a filtered view is a shareable
 * link and renders filtered on first paint.
 *
 * Phone: search full width, the level control full width, then the two
 * selects side by side. From `lg` it is one row with the selects on the right.
 */
export default function PathsFilterBar({
  currentLevel,
  currentQuery,
  currentSort,
  currentSubject,
  subjects,
  totalCount,
  filteredCount,
}: PathsFilterBarProps) {
  const t = useTranslations("paths");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [query, setQuery] = useState(currentQuery);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync the field when the URL's query changes from outside (back button,
  // reset) — adjusted during render rather than in an effect, so the field
  // never paints one frame behind the URL.
  const [syncedQuery, setSyncedQuery] = useState(currentQuery);
  if (currentQuery !== syncedQuery) {
    setSyncedQuery(currentQuery);
    setQuery(currentQuery);
  }

  // "/" or Cmd/Ctrl+K focuses search — never while the visitor is typing elsewhere.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const el = e.target;
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement ||
        (el instanceof HTMLElement && el.isContentEditable)
      ) {
        return;
      }
      if (e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const navigateParams = (updater: (params: URLSearchParams) => void, replace = false) => {
    const next = new URLSearchParams(searchParams.toString());
    updater(next);
    const queryString = next.toString();
    const targetUrl = queryString ? `${pathname}?${queryString}` : pathname;
    startTransition(() => {
      if (replace) router.replace(targetUrl, { scroll: false });
      else router.push(targetUrl, { scroll: false });
    });
  };

  const setParam = (key: string, value: string, defaultValue: string) => {
    navigateParams((params) => {
      if (!value || value === defaultValue) params.delete(key);
      else params.set(key, value);
    });
  };

  // Debounced search query
  useEffect(() => {
    if (query === currentQuery) return;
    const timer = setTimeout(() => {
      navigateParams((params) => {
        if (query.trim()) params.set("q", query.trim());
        else params.delete("q");
      }, true);
    }, 250);
    return () => clearTimeout(timer);
    // navigateParams is recreated every render; the debounce keys on the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, currentQuery]);

  const handleClearSearch = () => {
    setQuery("");
    inputRef.current?.focus();
    navigateParams((params) => params.delete("q"), true);
  };

  const handleResetFilters = () => {
    setQuery("");
    startTransition(() => router.push(pathname, { scroll: false }));
  };

  const hasActiveFilters =
    currentLevel !== "all" || currentQuery !== "" || currentSort !== "popular" || currentSubject !== "";
  const showSubject = subjects.length > 1;

  return (
    <div className="mb-6">
      <div role="search" aria-label={t("filterBarLabel")} className="flex flex-col gap-3 lg:flex-row lg:items-center">
        {/* Search */}
        <div className="focus-shell relative w-full rounded-md border border-divider bg-bg-surface lg:max-w-xs">
          <label htmlFor="paths-search-input" className="sr-only">
            {t("searchLabel")}
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            id="paths-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            autoComplete="off"
            aria-busy={isPending}
            className="h-11 w-full bg-transparent pl-9 pr-12 text-base text-text-heading placeholder:text-text-muted sm:text-body-md"
          />
          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center">
            {query ? (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label={t("clearSearch")}
                className="focus-field flex size-8 items-center justify-center rounded-md text-text-muted hover:text-text-heading"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="hidden rounded-md border border-divider px-1.5 text-small text-text-muted sm:inline-block"
              >
                /
              </kbd>
            )}
          </div>
        </div>

        {/* Level — a segmented control on a neutral track */}
        <div
          role="group"
          aria-label={t("filterLevel")}
          className="flex gap-1 rounded-md bg-paper p-1 lg:inline-flex"
        >
          {VALID_LEVELS.map((level) => {
            const isSelected = currentLevel === level;
            const label = level === "all" ? t("levelAll") : t(`difficulty.${level}`);
            return (
              <button
                key={level}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setParam("level", level, "all")}
                className={`focus-field min-h-11 flex-auto whitespace-nowrap rounded-md px-2 text-small font-medium transition-colors duration-150 lg:min-h-9 lg:flex-none lg:px-3 ${
                  isSelected
                    ? "border border-divider bg-bg-surface text-text-heading"
                    : "border border-transparent text-text-muted hover:text-text-heading"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Subject + sort, right-aligned from lg */}
        <div className={`grid gap-3 lg:ml-auto lg:flex ${showSubject ? "grid-cols-2" : "grid-cols-1"}`}>
          {showSubject && (
            <div className="relative min-w-0">
              <label htmlFor="paths-subject-select" className="sr-only">
                {t("filterSubject")}
              </label>
              <select
                id="paths-subject-select"
                value={currentSubject}
                onChange={(e) => setParam("subject", e.target.value, "")}
                className="focus-field h-11 w-full cursor-pointer appearance-none truncate rounded-md border border-divider bg-bg-surface pl-3 pr-9 text-base text-text-heading hover:border-brand/40 sm:text-body-md lg:w-48"
              >
                <option value="">{t("allSubjects")}</option>
                {subjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
            </div>
          )}

          <div className="relative min-w-0">
            <label htmlFor="paths-sort-select" className="sr-only">
              {t("sortLabel")}
            </label>
            <select
              id="paths-sort-select"
              value={currentSort}
              onChange={(e) => setParam("sort", e.target.value, "popular")}
              className="focus-field h-11 w-full cursor-pointer appearance-none truncate rounded-md border border-divider bg-bg-surface pl-3 pr-9 text-base text-text-heading hover:border-brand/40 sm:text-body-md lg:w-44"
            >
              {VALID_SORTS.map((opt) => (
                <option key={opt} value={opt}>
                  {t("sortLabel")}: {t(`sort.${opt}`)}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-small tabular-nums text-text-muted" aria-live="polite">
          {t("showingPaths", { filtered: filteredCount, total: totalCount })}
        </p>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="focus-field rounded-md text-small font-medium text-brand underline-offset-4 hover:underline"
          >
            {t("resetFilters")}
          </button>
        )}
      </div>
    </div>
  );
}
