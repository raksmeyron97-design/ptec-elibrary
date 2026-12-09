"use client";

import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import type { LearningPathSummary, PathProgressRecord } from "@/app/actions/learning-paths";
import { getMyPathProgress } from "@/app/actions/learning-paths";
import { progressState } from "@/lib/learning-paths/format";
import { hasActivePathFilters, type PathsFilterParams } from "@/lib/learning-paths/filter";
import PathsFilterBar from "./PathsFilterBar";
import PathCard from "./PathCard";
import ContinueRail from "./ContinueRail";

interface PathsCatalogueClientProps {
  /** Already filtered and sorted on the server from the URL. */
  paths: LearningPathSummary[];
  totalCount: number;
  filterParams: PathsFilterParams;
  subjects: string[];
  /** The curator's featured path — led with on the unfiltered view. */
  featuredId?: string | null;
}

export default function PathsCatalogueClient({
  paths,
  totalCount,
  filterParams,
  subjects,
  featuredId,
}: PathsCatalogueClientProps) {
  const t = useTranslations("paths");
  const [progressRecords, setProgressRecords] = useState<PathProgressRecord[]>([]);

  // Fetched client-side so the page shell stays shared-cache-safe; a
  // signed-out visitor gets [] and the strip and bars simply never render.
  useEffect(() => {
    let cancelled = false;
    getMyPathProgress()
      .then((records) => {
        if (!cancelled && records.length > 0) setProgressRecords(records);
      })
      .catch(() => {
        // anonymous / offline — nothing to show
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const progressMap = new Map(progressRecords.map((r) => [r.pathId, r]));
  const inProgress = progressRecords.filter((r) => progressState(r) === "in-progress");

  // The featured path is the first card, not a separate hero — and only on
  // the default view: a visitor who chose "Shortest" asked for that order.
  const lead = !hasActivePathFilters(filterParams) && featuredId ? featuredId : null;
  const gridPaths = lead
    ? [...paths.filter((p) => p.id === lead), ...paths.filter((p) => p.id !== lead)]
    : paths;

  return (
    <div>
      <ContinueRail inProgress={inProgress} />

      <PathsFilterBar
        currentLevel={filterParams.level}
        currentQuery={filterParams.q}
        currentSort={filterParams.sort}
        currentSubject={filterParams.subject}
        subjects={subjects}
        totalCount={totalCount}
        filteredCount={paths.length}
      />

      <h2 id="all-paths-heading" className="sr-only">
        {t("allPathsHeading")}
      </h2>

      {gridPaths.length === 0 ? (
        <div className="rounded-card border border-divider bg-bg-surface px-5 py-12 text-center">
          <p className="text-h3 font-semibold text-text-heading">{t("noResultsTitle")}</p>
          <p className="mt-2 text-body-md text-text-muted">{t("noResultsHint")}</p>
          <Link
            href="/paths"
            className="focus-field mt-5 inline-flex min-h-11 items-center rounded-md border border-divider bg-bg-surface px-4 text-label text-text-heading transition-colors duration-150 hover:border-brand/40"
          >
            {t("resetFilters")}
          </Link>
        </div>
      ) : (
        <ul
          role="list"
          aria-labelledby="all-paths-heading"
          className="grid list-none gap-6 sm:grid-cols-2 lg:grid-cols-3"
        >
          {gridPaths.map((p) => (
            <li key={p.id} className="flex">
              <PathCard path={p} progress={progressMap.get(p.id) ?? null} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
