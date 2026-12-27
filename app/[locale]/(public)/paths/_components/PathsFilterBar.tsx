"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, Search, X } from "lucide-react";
import type { PathDifficulty } from "@/app/actions/learning-paths";
import { VALID_LEVELS, VALID_SORTS, hasActivePathFilters, type PathsFilterParams } from "@/lib/learning-paths/filter";
import { PATH_TRACKS, type PathTrack } from "@/lib/learning-paths/taxonomy";
import { localizeDigits } from "@/lib/reader/page-input";
import Segmented from "./Segmented";

/**
 * The list's toolbar: search, subject, level and sort, then one count line.
 * It owns no filter state; every control hands its change up as an address
 * parameter (`null` removes it).
 */
export default function PathsFilterBar({
  params,
  tracks,
  levels,
  totalCount,
  filteredCount,
  onChange,
  onReset,
}: {
  params: PathsFilterParams;
  /** One entry per path in the collection, for the counts and for offering only what exists. */
  tracks: readonly (PathTrack | null)[];
  levels: readonly (PathDifficulty | null)[];
  totalCount: number;
  filteredCount: number;
  onChange: (change: Record<string, string | null>, replace?: boolean) => void;
  onReset: () => void;
}) {
  const t = useTranslations("paths");
  const locale = useLocale();
  const [query, setQuery] = useState(params.q);
  const inputRef = useRef<HTMLInputElement>(null);

  // Follow the address when it changes from outside (Back, reset) — during
  // render, so the field never paints one frame behind it.
  const [syncedQuery, setSyncedQuery] = useState(params.q);
  if (params.q !== syncedQuery) {
    setSyncedQuery(params.q);
    if (params.q !== query.trim()) setQuery(params.q);
  }

  // "/" or Cmd/Ctrl+K focuses search — never while the visitor is typing elsewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target;
      if (el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (query.trim() === params.q) return;
    const timer = setTimeout(() => onChange({ q: query.trim() || null }, true), 200);
    return () => clearTimeout(timer);
    // `onChange` is new every render; the wait is keyed on the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, params.q]);

  const num = (n: number) => localizeDigits(n, locale);
  const count = <T,>(list: readonly T[], value: T) => list.filter((x) => x === value).length;
  const trackOptions = [
    { value: "all" as const, label: t("levelAll"), count: num(totalCount) },
    ...PATH_TRACKS.filter((k) => count(tracks, k) > 0 || params.track === k).map((k) => ({
      value: k,
      label: t(`track.${k}`),
      count: num(count(tracks, k)),
    })),
  ];
  const levelOptions = VALID_LEVELS.filter((l) => l === "all" || l === params.level || count(levels, l) > 0).map((l) => ({
    value: l,
    label: l === "all" ? t("allDifficulties") : t(`difficulty.${l}`),
  }));

  return (
    <div className="mb-3">
      <div role="search" aria-label={t("filterBarLabel")} className="flex flex-wrap items-center gap-3">
        <div className="focus-shell relative w-full rounded-[10px] border border-border-strong bg-bg-surface lg:w-64">
          <label htmlFor="paths-search-input" className="sr-only">
            {t("searchLabel")}
          </label>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            id="paths-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            autoComplete="off"
            className="h-[42px] w-full bg-transparent pl-9 pr-11 text-base text-text-heading placeholder:text-text-muted lg:text-label lg:font-normal"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              aria-label={t("clearSearch")}
              className="focus-field absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-text-muted hover:text-text-heading"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {trackOptions.length > 2 && (
          <Segmented
            name="track"
            label={t("filterSubject")}
            value={params.track ?? "all"}
            options={trackOptions}
            onChange={(v) => onChange({ track: v === "all" ? null : v, subject: null })}
          />
        )}
        {levelOptions.length > 2 && (
          <Segmented
            name="level"
            label={t("filterLevel")}
            value={params.level}
            options={levelOptions}
            onChange={(v) => onChange({ level: v === "all" ? null : v })}
          />
        )}

        <label className="relative flex items-center gap-2 text-label font-normal text-text-muted lg:ml-auto">
          {t("sortLabel")}
          <select
            value={params.sort}
            onChange={(e) => onChange({ sort: e.target.value === "popular" ? null : e.target.value })}
            className="focus-field h-[42px] cursor-pointer appearance-none rounded-[10px] border border-border-strong bg-bg-surface pl-3.5 pr-9 text-base font-semibold text-text-heading hover:border-brand/50 lg:text-label"
          >
            {VALID_SORTS.map((opt) => (
              <option key={opt} value={opt}>
                {t(`sort.${opt}`)}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2" aria-hidden="true" />
        </label>
      </div>

      <div className="mt-4 flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1">
        <p className="text-label font-normal tabular-nums text-text-muted" aria-live="polite">
          {localizeDigits(t("showingPaths", { filtered: filteredCount, total: totalCount }), locale)}
        </p>
        {hasActivePathFilters(params) && filteredCount > 0 && (
          <button
            type="button"
            onClick={onReset}
            className="focus-field rounded-md text-label font-semibold text-brand underline-offset-4 hover:underline"
          >
            {t("resetFilters")}
          </button>
        )}
      </div>
    </div>
  );
}
