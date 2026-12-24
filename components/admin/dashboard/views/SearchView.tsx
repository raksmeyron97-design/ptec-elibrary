import type { CSSProperties } from "react";
import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import { getSearchAiData, type QueryTableRow } from "@/lib/admin/intelligence";
import { compareTrend, serializeDashboardFilters, type DashboardFilters } from "@/lib/admin/dashboard-shared";
import BarChart from "../BarChart";
import DashPanel from "../DashPanel";
import DataFreshnessBar from "../DataFreshnessBar";
import Figure from "../Figure";
import OpportunityList from "../OpportunityList";
import { numberFormat } from "../formatters";

const QUERY_VIEWS = ["all", "zero", "noClick", "trending"] as const;
type QueryView = (typeof QUERY_VIEWS)[number];

export default async function SearchView({
  filters,
  queryViewParam,
}: {
  filters: DashboardFilters;
  queryViewParam?: string;
}) {
  const t = await getTranslations("adminDashboard.searchAi");
  const locale = await getLocale();
  const nf = numberFormat(locale);
  const data = await getSearchAiData(filters);
  const s = data.search;

  const queryView: QueryView = (QUERY_VIEWS as readonly string[]).includes(queryViewParam ?? "")
    ? (queryViewParam as QueryView)
    : "all";

  const baseQs = serializeDashboardFilters(filters);
  const hrefFor = (v: QueryView) => {
    const sp = new URLSearchParams(baseQs);
    if (v !== "all") sp.set("qview", v);
    const str = sp.toString();
    return str ? `/admin?${str}` : "/admin";
  };

  const filteredRows: QueryTableRow[] = s.queryTable
    .filter((r) =>
      queryView === "zero" ? r.zero : queryView === "noClick" ? r.noClick : queryView === "trending" ? r.trending : true,
    )
    .slice(0, 15);

  // Search-health thresholds: CTR under 10% and zero-result rate over 15%
  // are amber; zero-result over 25% is red. The tick on each meter and the sr
  // text say the same without the colour.
  const ctrTone = s.ctr !== null && s.ctr < 10 ? ("warn" as const) : undefined;
  const zeroTone =
    s.zeroRate === null ? undefined : s.zeroRate > 25 ? ("crit" as const) : s.zeroRate > 15 ? ("warn" as const) : undefined;

  const status = (r: QueryTableRow) => {
    const [cls, key] = r.suspectedTest
      ? ["dash-status--neutral", "test"]
      : r.zero
        ? ["dash-status--crit", "zero"]
        : r.noClick
          ? ["dash-status--warn", "noClick"]
          : r.trending
            ? ["dash-status--ok", "trending"]
            : [null, null];
    return key ? <span className={`dash-state ${cls}`}>{t(`status.${key}`)}</span> : "–";
  };

  const zeroTotal = s.trend.reduce((sum, p) => sum + p.zeroResults, 0);
  const ai = data.ai;

  return (
    <div className="dash-view">
      <section aria-label={t("searchSection")} className="dash-row">
        <div className="dash-figures" style={{ "--n": 5 } as CSSProperties}>
          <Figure
            name={t("totalSearches")}
            definition={t("totalSearchesDef")}
            value={nf.format(s.total)}
            trend={filters.compare && s.previousTotal > 0 ? compareTrend(s.total, s.previousTotal, "") : null}
            spark={s.trend.map((p) => ({ date: p.date, value: p.searches }))}
            accent="views"
            note={filters.compare && s.previousTotal > 0 ? t("prevValue", { value: nf.format(s.previousTotal) }) : undefined}
          />
          <Figure
            name={t("sessions")}
            value={s.sessions === null ? "–" : nf.format(s.sessions)}
            note={s.sessions === null ? t("collectingHint") : t("sessionsHint")}
          />
          <Figure
            name={t("ctr")}
            definition={t("ctrTick")}
            value={s.ctr === null ? "–" : `${s.ctr}%`}
            meter={s.ctr === null ? null : { pct: s.ctr, warnAt: 10, color: "var(--ptec-series-views)" }}
            note={t("ctrHint")}
            tone={ctrTone}
            toneLabel={ctrTone ? t("thresholdWarn") : undefined}
          />
          <Figure
            name={t("zeroRate")}
            definition={`${t("zeroRateDef")}. ${t("zeroRateTick")}.`}
            value={s.zeroRate === null ? "–" : `${s.zeroRate}%`}
            meter={s.zeroRate === null ? null : { pct: s.zeroRate, warnAt: 15, color: "var(--ptec-series-downloads)" }}
            note={s.avgResults === null ? undefined : t("avgResults", { value: s.avgResults })}
            tone={zeroTone}
            toneLabel={zeroTone === "crit" ? t("thresholdCritical") : zeroTone === "warn" ? t("thresholdWarn") : undefined}
          />
          <Figure
            name={t("kmShare")}
            value={s.kmSharePct === null ? "–" : `${s.kmSharePct}%`}
            meter={s.kmSharePct === null ? null : { pct: s.kmSharePct, color: "var(--ptec-series-reader)" }}
            note={t("kmShareHint")}
          />
        </div>
      </section>

      <div className="dash-row dash-row--aside">
        <DashPanel id="search-trend" title={t("trendTitle")} note={t("trendSubtitle")}>
          <BarChart
            points={s.trend.map((p) => ({ date: p.date, value: p.searches, top: p.zeroResults }))}
            granularity={filters.range === "today" ? "hour" : "day"}
            label={t("trendSearches")}
            baseLabel={t("trendFound")}
            topLabel={t("trendNoResults")}
            summary={t("trendSr", { total: s.total, zero: zeroTotal })}
            empty={t("trendEmpty")}
          />
        </DashPanel>

        <DashPanel
          id="opportunities"
          title={t("opportunitiesTitle")}
          action={
            <Link href="/admin/search-insights" className="dash-link">
              {t("actOnThis")}
            </Link>
          }
        >
          <OpportunityList
            items={data.opportunities.slice(0, 6).map(({ kind, term, count }) => ({ kind, term, count }))}
          />
        </DashPanel>
      </div>

      <div className="dash-row">
        <DashPanel id="query-table" title={t("queryTableTitle")}>
          <nav aria-label={t("queryViewsLabel")} className="dash-choices mb-2">
            {QUERY_VIEWS.map((v) => (
              <Link
                key={v}
                href={hrefFor(v)}
                scroll={false}
                aria-current={v === queryView ? "page" : undefined}
                className="dash-choice"
              >
                {t(`queryViews.${v}`)}
              </Link>
            ))}
          </nav>
          {filteredRows.length === 0 ? (
            <p className="dash-none">{t("noQueries")}</p>
          ) : (
            <section className="dash-scroll" tabIndex={0} aria-labelledby="query-table-heading">
              <table className="dash-table min-w-[540px] sm:min-w-[720px]">
                <thead>
                  <tr>
                    <th scope="col" className="w-[34%]">{t("queryCols.query")}</th>
                    <th scope="col" data-start="" className="dash-hide-phone">{t("queryCols.lang")}</th>
                    <th scope="col">{t("queryCols.searches")}</th>
                    <th scope="col">{t("queryCols.results")}</th>
                    <th scope="col">{t("queryCols.clicks")}</th>
                    <th scope="col">{t("queryCols.ctr")}</th>
                    <th scope="col">{t("queryCols.status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((r) => (
                    <tr key={r.term}>
                      <th scope="row">
                        <span className="dash-clamp" dir="auto">{r.term}</span>
                      </th>
                      <td data-start="" className="dash-hide-phone">{r.lang ? t(`langNames.${r.lang}`) : "–"}</td>
                      <td>
                        <b>{nf.format(r.searches)}</b>
                        {filters.compare && r.prevSearches > 0 && (
                          <span className="dash-small"> ({nf.format(r.prevSearches)})</span>
                        )}
                      </td>
                      <td>{r.avgResults ?? "–"}</td>
                      <td>{nf.format(r.clicks)}</td>
                      <td>{r.ctrPct === null ? "–" : `${r.ctrPct}%`}</td>
                      <td>{status(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <p className="dash-small mt-2">{t("testQueryNote")}</p>
        </DashPanel>
      </div>

      <div className="dash-row">
        <DashPanel id="ai" title={t("aiTitle")} note={ai.collecting ? t("aiCollectingShort") : undefined}>
          {!ai.collecting && (
            <div className="dash-figures">
              <Figure name={t("aiRequests")} value={nf.format(ai.total)} />
              <Figure name={t("aiOkRate")} value={ai.okRate === null ? "–" : `${ai.okRate}%`} />
              <Figure
                name={t("aiLatency")}
                value={ai.avgLatencyMs === null ? "–" : `${nf.format(ai.avgLatencyMs)} ms`}
              />
              <Figure name={t("aiQuota")} value={nf.format(ai.quotaHits)} />
            </div>
          )}
        </DashPanel>
      </div>

      <DataFreshnessBar generatedAt={data.generatedAt} />
    </div>
  );
}
