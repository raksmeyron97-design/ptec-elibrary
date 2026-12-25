import { getLocale, getTranslations } from "next-intl/server";
import Pagination from "@/components/ui/core/Pagination";
import { dateTimeFormat, numberFormat } from "@/components/admin/dashboard/formatters";
import { Nothing } from "@/components/admin/insights/parts";
import type { ExportSearchActivityInput, SearchActivityRow } from "@/app/actions/search-insights";
import {
  ACTIVITY_RESULT_FILTERS,
  DEFAULT_PAGE_SIZE,
  PAGE_SIZES,
  SEARCH_LANGUAGES,
  type PaginatedResult,
} from "@/lib/admin/search-insights-shared";
import ActivityExportButton from "./ActivityExportButton";
import UrlFilters, { type UrlPick } from "@/components/admin/insights/UrlFilters";

/**
 * The raw search log, paginated server-side: `getSearchActivityPage()` uses
 * PostgREST `range()` with an exact count, so exactly one page of rows is sent
 * however large search_queries is.
 */
export default async function SearchActivityTable({
  page,
  filters,
  exportFilters,
  resourceTypes,
  searchParams,
  basePath,
}: {
  page: PaginatedResult<SearchActivityRow> & { available: boolean };
  filters: { aq: string; alang: string; astatus: string; atype: string; asize: number };
  exportFilters: ExportSearchActivityInput;
  resourceTypes: string[];
  searchParams: Record<string, string | undefined>;
  basePath: string;
}) {
  const [t, tp, tk, locale] = await Promise.all([
    getTranslations("adminSearchInsights.activity"),
    getTranslations("adminSearchInsights.pick"),
    getTranslations("adminSearchInsights.kind"),
    getLocale(),
  ]);
  const when = dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const nf = numberFormat(locale);
  const kind = (type: string | null) => (!type ? tk("all") : tk.has(type) ? tk(type) : type);

  const picks: UrlPick[] = [
    {
      param: "astatus",
      label: t("statusLabel"),
      value: filters.astatus,
      fallback: "all",
      options: ACTIVITY_RESULT_FILTERS.map((value) => ({ value, label: t(`resultStatus.${value}`) })),
    },
    {
      param: "alang",
      label: t("languageLabel"),
      value: filters.alang,
      fallback: "all",
      options: SEARCH_LANGUAGES.map((value) => ({ value, label: t(`language.${value}`) })),
    },
  ];
  if (resourceTypes.length > 0) {
    picks.push({
      param: "atype",
      label: t("typeLabel"),
      value: filters.atype,
      fallback: "all",
      options: [{ value: "all", label: t("allTypes") }, ...resourceTypes.map((value) => ({ value, label: kind(value) }))],
    });
  }
  picks.push({
    param: "asize",
    label: t("rowsLabel"),
    value: String(filters.asize),
    fallback: String(DEFAULT_PAGE_SIZE),
    options: PAGE_SIZES.map((value) => ({ value: String(value), label: t("rowsPerPage", { count: value }) })),
  });

  return (
    <section id="search-activity" aria-label={t("title")}>
      <UrlFilters
        search={{ param: "aq", value: filters.aq, placeholder: t("searchPlaceholder") }}
        pageParam="apage"
        keep={{ view: "log" }}
        texts={{ find: tp("find"), none: tp("none") }}
        picks={picks}
      />
      <div className="ains-status">
        {t("count", { count: nf.format(page.total) })}
        <ActivityExportButton filters={exportFilters} />
      </div>

      {page.items.length === 0 ? (
        <Nothing title={t("emptyTitle")}>{t("emptyBody")}</Nothing>
      ) : (
        <table className="adm-table ains-table">
          <caption className="sr-only">{t("caption")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("col.query")}</th>
              <th scope="col">{t("col.results")}</th>
              <th scope="col">{t("col.language")}</th>
              <th scope="col">{t("col.type")}</th>
              <th scope="col">{t("col.searchedAt")}</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((row) => (
              <tr key={row.id}>
                <td className="adm-title" dir="auto">
                  {row.term}
                </td>
                <td data-label={t("col.results")} className="tabular-nums">
                  {row.resultCount === null ? (
                    <span className="adm-meta">{t("unknownResults")}</span>
                  ) : row.resultCount === 0 ? (
                    <span className="adm-word adm-word--bad">{t("noResults")}</span>
                  ) : (
                    nf.format(row.resultCount)
                  )}
                </td>
                <td data-label={t("col.language")}>{t(`language.${row.language}`)}</td>
                <td data-label={t("col.type")}>{kind(row.resourceType)}</td>
                <td data-label={t("col.searchedAt")}>{when.format(new Date(row.searchedAt))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {page.totalPages > 1 && (
        <div className="ains-pager">
          <Pagination
            currentPage={page.page}
            totalPages={page.totalPages}
            totalItems={page.total}
            pageSize={page.pageSize}
            searchParams={searchParams}
            basePath={basePath}
            pageParam="apage"
          />
        </div>
      )}
    </section>
  );
}
