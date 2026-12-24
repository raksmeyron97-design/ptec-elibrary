"use client";

import { useTranslations } from "next-intl";
import { FilterLink } from "@/components/ui/books/ClientNavWrapper";

/**
 * Empty state for the results grid. Two shapes:
 *  - `filtered` (a search/filter is active) → explains nothing matched, echoes
 *    the query, and offers to clear it.
 *  - otherwise (a genuinely empty system) → a reassuring "check back soon".
 */
export default function PostsEmptyState({
  basePath,
  filtered,
  query,
}: {
  basePath: string;
  filtered: boolean;
  query?: string;
}) {
  const t = useTranslations("posts");

  return (
    <div className="py-12">
      <h2 className="font-record text-[22px] font-bold text-text-heading [&:lang(km)]:leading-[1.6]">
        {filtered ? t("noResults") : t("noPostsFound")}
      </h2>
      <p className="mt-1.5 text-[16px] text-text-body">
        {filtered
          ? query
            ? t("noResultsForQuery", { query })
            : t("emptyHintSearch")
          : t("emptyHintEmpty")}
      </p>
      {filtered && (
        <FilterLink
          href={basePath}
          className="focus-field mt-2 inline-flex min-h-11 items-center rounded-sm font-semibold text-brand hover:underline"
        >
          {t("clearFilters")}
        </FilterLink>
      )}
    </div>
  );
}
