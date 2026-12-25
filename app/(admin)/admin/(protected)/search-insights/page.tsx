import { cache, Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import {
  getSearchActivityPage,
  getSearchInsightsOverview,
  getSearchResourceTypes,
  getZeroResultWorkspace,
} from "@/app/actions/search-insights";
import {
  parseSearchInsightsFilters,
  searchViewOf,
  searchViewQuery,
  SEARCH_VIEWS,
  type SearchInsightsFilters,
  type SearchView,
} from "@/lib/admin/search-insights-shared";
import DashCover from "@/components/admin/dashboard/DashCover";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { BarList, Nothing, SectionHead } from "@/components/admin/insights/parts";
import { PageHeader, PageTabs } from "@/components/admin/kit";
import InsightsToolbar from "./_components/InsightsToolbar";
import KpiGrid from "./_components/KpiGrid";
import PopularSearches from "./_components/PopularSearches";
import SearchActivityChart from "./_components/SearchActivityChart";
import SearchActivityTable from "./_components/SearchActivityTable";
import { FiguresWait, OverviewWait, TableWait } from "./_components/Skeletons";
import ZeroResultWorkspace from "./_components/ZeroResultWorkspace";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import "@/app/admin-insights.css";

export const dynamic = "force-dynamic";

const BASE_PATH = "/admin/search-insights";
const INCOMPLETE_AFTER_MS = 60_000;

type Params = Record<string, string | undefined>;

// The numbers, the tabs and the open tab stream apart but share their queries:
// the row of numbers and the chart must never disagree about the window.
const loadOverview = cache(getSearchInsightsOverview);
const loadFailed = cache(getZeroResultWorkspace);

const hrefOf = (params: Params, view: SearchView, extra?: Record<string, string>) => {
  const query = searchViewQuery(params, view, extra);
  return query ? `${BASE_PATH}?${query}` : BASE_PATH;
};

async function Numbers({ filters }: { filters: SearchInsightsFilters }) {
  const [t, locale, overview] = await Promise.all([
    getTranslations("adminSearchInsights"),
    getLocale(),
    loadOverview(filters),
  ]);
  const { kpis } = overview;
  return (
    <>
      <KpiGrid kpis={kpis} previous={overview.previousKpis} days={overview.window.days} />
      {!overview.aggregatesAvailable && (
        <p role="status" className="ains-note">
          {t("aggregatesPending")}
        </p>
      )}
      {kpis.unmeasured > 0 && (
        <p className="ains-note">{t("kpi.unmeasured", { count: numberFormat(locale).format(kpis.unmeasured) })}</p>
      )}
    </>
  );
}

async function Tabs({ view, params, count }: { view: SearchView; params: Params; count?: number }) {
  const t = await getTranslations("adminSearchInsights.tabs");
  return (
    <PageTabs
      label={t("label")}
      active={view}
      tabs={SEARCH_VIEWS.map((key) => ({
        key,
        label: t(key),
        href: hrefOf(params, key),
        count: key === "zero" ? count : undefined,
      }))}
    />
  );
}

async function CountedTabs({ filters, ...rest }: { filters: SearchInsightsFilters; view: SearchView; params: Params }) {
  const { statusCounts } = await loadFailed(filters);
  return <Tabs {...rest} count={statusCounts.needsReview} />;
}

async function Overview({ filters, params }: { filters: SearchInsightsFilters; params: Params }) {
  const [t, locale, overview] = await Promise.all([
    getTranslations("adminSearchInsights"),
    getLocale(),
    loadOverview(filters),
  ]);
  const nf = numberFormat(locale);
  const now = Date.parse(overview.generatedAt);
  const total = overview.kpis.searches;
  const share = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);
  const kind = (type: string) => (t.has(`kind.${type}`) ? t(`kind.${type}`) : type);
  const bar = (key: string, name: string, count: number) => ({
    key,
    name,
    detail: nf.format(count),
    value: `${nf.format(share(count))}%`,
    percent: share(count),
  });

  return (
    <>
      <div className="ains-two">
        <SearchActivityChart
          points={overview.trend}
          previous={overview.previousTrend}
          bucketDays={overview.bucketDays}
          running={now - Date.parse(overview.window.until) < INCOMPLETE_AFTER_MS}
        />
        <div className="ains-side">
          <section aria-labelledby="ains-language">
            <SectionHead id="ains-language" title={t("language.title")} />
            {total === 0 ? (
              <p className="ains-none">{t("language.empty")}</p>
            ) : (
              <BarList items={(["km", "en", "other"] as const).map((key) => bar(key, t(`language.${key}`), overview.languageUsage[key]))} />
            )}
          </section>
          {overview.typeUsage.length > 0 && (
            <section aria-labelledby="ains-kind">
              <SectionHead id="ains-kind" title={t("kind.title")} />
              <BarList items={overview.typeUsage.map(({ type, count }) => bar(type, kind(type), count))} />
            </section>
          )}
        </div>
      </div>

      <div className="ains-half">
        <PopularSearches
          items={overview.topTerms}
          totalSearches={total}
          now={now}
          viewAllHref={hrefOf(params, "log")}
          termHref={(term) => hrefOf(params, "log", { aq: term })}
        />
        <PopularSearches
          variant="zero"
          items={overview.zeroResultTerms}
          totalSearches={total}
          now={now}
          viewAllHref={hrefOf(params, "zero")}
          termHref={(term) => hrefOf(params, "zero", { q: term })}
        />
      </div>

      <section className="ains-row" aria-labelledby="ains-clicked">
        <SectionHead id="ains-clicked" title={t("clicked.title")} note={t("clicked.subtitle")} />
        {overview.clickedResults.length === 0 ? (
          <Nothing title={t("clicked.emptyTitle")}>{t("clicked.emptyBody")}</Nothing>
        ) : (
          <ol className="ains-shelf">
            {overview.clickedResults.map((item) => (
              <li key={item.url}>
                <a href={item.url} dir="auto">
                  <DashCover coverUrl={item.coverUrl} seed={item.url} />
                  <strong>{item.term}</strong>
                </a>
                <span>
                  {kind(item.type)}, {t("clicked.count", { count: nf.format(item.count) })}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

async function Failed({ filters, params }: { filters: SearchInsightsFilters; params: Params }) {
  const data = await loadFailed(filters);
  return <ZeroResultWorkspace data={data} filters={filters} searchParams={params} basePath={BASE_PATH} now={await clock()} />;
}

async function Log({ filters, params }: { filters: SearchInsightsFilters; params: Params }) {
  const [page, resourceTypes] = await Promise.all([getSearchActivityPage(filters), getSearchResourceTypes()]);
  const { aq, alang, astatus, atype, asize, range, from, to } = filters;
  return (
    <SearchActivityTable
      page={page}
      filters={{ aq, alang, astatus, atype, asize }}
      exportFilters={{ range, from, to, aq, alang, astatus, atype }}
      resourceTypes={resourceTypes}
      searchParams={params}
      basePath={BASE_PATH}
    />
  );
}

/** One moment for the server and the browser, so "2 days ago" reads the same. */
async function clock() {
  return Date.now();
}

/**
 * Search Insights: the numbers, then three tabs (what is searched, what found
 * nothing, the raw log).
 *
 * All page state lives in the URL and is parsed through one whitelisting
 * parser (lib/admin/search-insights-shared.ts), so a filtered view is
 * shareable and nothing from the query string reaches a query unvalidated.
 * Every section is scoped by the SAME window.
 */
export default async function SearchInsightsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRouteAccess("insights.search");

  const raw = await searchParams;
  const filters = parseSearchInsightsFilters(raw);
  const t = await getTranslations("adminSearchInsights");
  const params: Params = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  );
  const view = searchViewOf(params);

  return (
    <div className="adm-page ains">
      <PageHeader
        title={t("title")}
        description={
          <>
            <p className="ains-lead">{t("description")}</p>
            <InsightsToolbar
              range={filters.range}
              from={filters.from}
              to={filters.to}
              compare={filters.compare}
              generatedAt={new Date(await clock()).toISOString()}
            />
          </>
        }
      />
      <Suspense fallback={<FiguresWait />}>
        <Numbers filters={filters} />
      </Suspense>
      <Suspense fallback={<Tabs view={view} params={params} />}>
        <CountedTabs filters={filters} view={view} params={params} />
      </Suspense>
      <Suspense key={view} fallback={view === "overview" ? <OverviewWait /> : <TableWait />}>
        {view === "zero" ? (
          <Failed filters={filters} params={params} />
        ) : view === "log" ? (
          <Log filters={filters} params={params} />
        ) : (
          <Overview filters={filters} params={params} />
        )}
      </Suspense>
    </div>
  );
}
