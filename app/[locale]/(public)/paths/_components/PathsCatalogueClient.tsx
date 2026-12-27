"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight, LayoutGrid, List } from "lucide-react";
import type { LearningPathSummary, PathProgressRecord } from "@/app/actions/learning-paths";
import { getMyPathProgress } from "@/app/actions/learning-paths";
import { Link } from "@/i18n/navigation";
import { LangText } from "@/components/ui/core/LangText";
import { progressState } from "@/lib/learning-paths/format";
import { filterAndSortPaths, parsePathsFilterParams, parsePathsView, type PathsView } from "@/lib/learning-paths/filter";
import { buildGradeTable } from "@/lib/learning-paths/grade-table";
import { deriveTrack } from "@/lib/learning-paths/taxonomy";
import ContinueRail from "./ContinueRail";
import GradeTable from "./GradeTable";
import PathCovers from "./PathCovers";
import PathsFilterBar from "./PathsFilterBar";
import Segmented from "./Segmented";
import { pathMeta, pathTitle } from "./path-meta";
import { useGlide } from "./use-glide";

/**
 * The catalogue: a table by grade, or a list with filters.
 *
 * The address holds the whole state (`view`, `q`, `track`, `level`, `sort`),
 * so every view is a link and the server renders it as asked. The collection
 * is a dozen paths and all of them are here already, so a change is answered
 * in the browser: it writes the address with the History API, which
 * `useSearchParams` follows, instead of asking the server for the same rows.
 */
export default function PathsCatalogueClient({
  paths,
  covers,
  featuredId,
}: {
  /** Every published path, unfiltered. */
  paths: LearningPathSummary[];
  /** Path id → cover URLs (lib/learning-paths/path-covers.ts). */
  covers: Record<string, string[]>;
  featuredId: string | null;
}) {
  const t = useTranslations("paths");
  const locale = useLocale();
  const searchParams = useSearchParams();
  const root = useRef<HTMLDivElement>(null);
  const [records, setRecords] = useState<PathProgressRecord[]>([]);

  // Fetched client-side so the page's HTML stays the same for everyone; a
  // signed-out visitor gets [] and nothing of it renders.
  useEffect(() => {
    let cancelled = false;
    getMyPathProgress()
      .then((mine) => {
        if (!cancelled && mine.length > 0) setRecords(mine);
      })
      .catch(() => {
        // anonymous / offline — nothing to show
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const query = searchParams.toString();
  const { params, view, shown } = useMemo(() => {
    const raw = new URLSearchParams(query);
    const params = parsePathsFilterParams(raw);
    return { params, view: parsePathsView(raw.get("view"), params), shown: filterAndSortPaths(paths, params) };
  }, [query, paths]);
  const table = useMemo(() => buildGradeTable(paths, featuredId), [paths, featuredId]);
  const progress = useMemo(() => new Map(records.map((r) => [r.pathId, r])), [records]);

  useGlide(root, `${view}|${query}`);

  const write = (change: Record<string, string | null>, replace = false) => {
    // Read from the address, not from this render: a debounced search may land after another change.
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(change)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    const qs = next.toString();
    const url = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  };
  const cleared = { q: null, track: null, level: null, sort: null, subject: null };
  const setView = (v: PathsView) => write(v === "list" ? { view: "list" } : { ...cleared, view: null });
  // A filter opened the list by itself (a shared link): keep the list when the filter goes.
  const setFilter = (change: Record<string, string | null>, replace?: boolean) => write({ view: "list", ...change }, replace);

  return (
    <div ref={root}>
      <ContinueRail inProgress={records.filter((r) => progressState(r) === "in-progress")} />

      <div className="reveal mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="all-paths-heading"
            className="font-record text-[28px] font-bold leading-[1.2] text-brand lg:text-[36px] [&:lang(km)]:text-[24px] [&:lang(km)]:leading-[1.55] lg:[&:lang(km)]:text-[30px]"
          >
            {view === "grade" ? t("chooseGrade") : t("allPathsHeading")}
          </h2>
          <p className="mt-1.5 text-[16px] leading-[1.65] text-text-body">{t("chooseGradeHint")}</p>
        </div>
        <Segmented
          name="view"
          label={t("viewLabel")}
          value={view}
          onChange={setView}
          options={[
            { value: "grade", label: <><LayoutGrid aria-hidden="true" className="size-4" />{t("viewGrade")}</> },
            { value: "list", label: <><List aria-hidden="true" className="size-4" />{t("viewList")}</> },
          ]}
        />
      </div>

      {view === "grade" ? (
        <GradeTable rows={table.rows} others={table.others} covers={covers} progress={progress} locale={locale} t={t} />
      ) : (
        <>
          <PathsFilterBar
            params={params}
            tracks={paths.map(deriveTrack)}
            levels={paths.map((p) => p.difficulty)}
            totalCount={paths.length}
            filteredCount={shown.length}
            onChange={setFilter}
            onReset={() => write({ ...cleared, view: "list" })}
          />
          {shown.length === 0 ? (
            <div className="border-y border-divider px-5 py-12 text-center">
              <p className="text-[18px] font-semibold leading-relaxed text-text-heading">{t("noResultsTitle")}</p>
              <p className="mt-1 text-body-md text-text-muted">{t("noResultsHint")}</p>
              <button
                type="button"
                onClick={() => write({ ...cleared, view: "list" })}
                className="focus-field mt-4 inline-flex min-h-11 items-center rounded-[10px] border border-border-strong bg-bg-surface px-5 text-label text-brand transition-colors hover:border-brand hover:bg-paper"
              >
                {t("resetFilters")}
              </button>
            </div>
          ) : (
            <ul role="list" aria-labelledby="all-paths-heading" className="relative border-b border-divider max-lg:-mx-[var(--page-gutter)]">
              {shown.map((path) => {
                const title = pathTitle(path, locale);
                const track = deriveTrack(path);
                const mine = progress.get(path.id);
                return (
                  <li key={path.id} data-glide={path.id} className="border-t border-divider bg-bg-body">
                    <Link href={`/paths/${path.slug}`} className="lp-row focus-field group flex items-center gap-4 px-[var(--page-gutter)] py-4 lg:gap-5 lg:px-4">
                      <PathCovers covers={covers[path.id] ?? []} title={title} className="w-[46px]" />
                      <span className="min-w-0 flex-1">
                        <LangText
                          text={title}
                          locale={locale}
                          className="lp-row-title block text-[16px] font-semibold leading-[1.4] text-text-heading lg:text-[17px] [&:lang(km)]:leading-[1.7]"
                        />
                        <span className="mt-0.5 block text-label font-normal tabular-nums text-text-muted">
                          {track && `${t(`track.${track}`)} · `}
                          {pathMeta(path, t, locale)}
                          {mine && progressState(mine) !== "not-started" && (
                            <span className="font-semibold text-success">
                              {" · "}
                              {t("stepsOf", { done: mine.completedSteps, total: mine.totalSteps })}
                            </span>
                          )}
                        </span>
                      </span>
                      <ArrowRight aria-hidden="true" className="lp-row-arrow size-[18px] shrink-0 text-brand" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
