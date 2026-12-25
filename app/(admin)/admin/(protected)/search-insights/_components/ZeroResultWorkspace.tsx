import { getLocale, getTranslations } from "next-intl/server";
import Pagination from "@/components/ui/core/Pagination";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { Nothing } from "@/components/admin/insights/parts";
import type { ZeroResultWorkspace as WorkspaceData } from "@/app/actions/search-insights";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZES,
  SEARCH_LANGUAGES,
  ZERO_RESULT_SORTS,
  ZERO_RESULT_STATUSES,
  type SearchInsightsFilters,
} from "@/lib/admin/search-insights-shared";
import UrlFilters from "@/components/admin/insights/UrlFilters";
import ZeroResultTable from "./ZeroResultTable";

/**
 * Failed searches, and what was done about them. The database collapses the
 * raw rows to distinct terms, and only the current page of entries is sent.
 */
export default async function ZeroResultWorkspace({
  data,
  filters,
  searchParams,
  basePath,
  now,
}: {
  data: WorkspaceData;
  filters: SearchInsightsFilters;
  searchParams: Record<string, string | undefined>;
  basePath: string;
  now: number;
}) {
  const [t, tp, locale] = await Promise.all([
    getTranslations("adminSearchInsights.zero"),
    getTranslations("adminSearchInsights.pick"),
    getLocale(),
  ]);
  const nf = numberFormat(locale);
  const filtered = Boolean(filters.q) || filters.lang !== "all" || filters.status !== "all";

  return (
    <section aria-label={t("title")}>
      <UrlFilters
        search={{ param: "q", value: filters.q, placeholder: t("searchPlaceholder") }}
        pageParam="page"
        keep={{ view: "zero" }}
        texts={{ find: tp("find"), none: tp("none") }}
        picks={[
          {
            param: "status",
            label: t("statusLabel"),
            value: filters.status,
            fallback: "all",
            options: ZERO_RESULT_STATUSES.map((value) => ({
              value,
              label: `${t(`status.${value}`)} (${nf.format(data.statusCounts[value] ?? 0)})`,
            })),
          },
          {
            param: "lang",
            label: t("languageLabel"),
            value: filters.lang,
            fallback: "all",
            options: SEARCH_LANGUAGES.map((value) => ({ value, label: t(`language.${value}`) })),
          },
          {
            param: "sort",
            label: t("sortLabel"),
            value: filters.sort,
            fallback: "count",
            options: ZERO_RESULT_SORTS.map((value) => ({ value, label: t(`sort.${value}`) })),
          },
          {
            param: "size",
            label: t("rowsLabel"),
            value: String(filters.size),
            fallback: String(DEFAULT_PAGE_SIZE),
            options: PAGE_SIZES.map((value) => ({ value: String(value), label: t("rowsPerPage", { count: value }) })),
          },
        ]}
      />
      <p className="ains-status">
        {t("total", { count: nf.format(data.total) })}
        {data.statusCounts.needsReview > 0 && (
          <span className="adm-word adm-word--wait">{t("needsReviewCount", { count: nf.format(data.statusCounts.needsReview) })}</span>
        )}
      </p>
      {data.truncated && (
        <p role="status" className="ains-note">
          {t("truncated")}
        </p>
      )}

      {data.items.length === 0 ? (
        <Nothing title={filtered ? t("noMatchTitle") : t("emptyTitle")}>{filtered ? t("noMatchBody") : t("emptyBody")}</Nothing>
      ) : (
        <ZeroResultTable entries={data.items} now={now} />
      )}

      {data.totalPages > 1 && (
        <div className="ains-pager">
          <Pagination
            currentPage={data.page}
            totalPages={data.totalPages}
            totalItems={data.total}
            pageSize={data.pageSize}
            searchParams={searchParams}
            basePath={basePath}
          />
        </div>
      )}
    </section>
  );
}
