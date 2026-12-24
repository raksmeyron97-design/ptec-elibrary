"use client";

import { useEffect, useMemo, useReducer } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { TrendPoint } from "@/lib/admin/dashboard";
import {
  aggregateSeries,
  autoGrain,
  CHART_GRAINS,
  type ChartGrain,
  type DashboardFilters,
  type DashboardMetric,
} from "@/lib/admin/dashboard-shared";
import {
  analyticsBucketKeyFromDay,
  parseAnalyticsBucket,
} from "@/lib/admin/analytics-time";
import type { EngagementBreakdownRequest } from "@/lib/admin/engagement-breakdown";
import type { EngagementSeries } from "../LegacyEngagementChart";
import { useMetricSelection } from "../MetricSelection";
import InfoTip from "../InfoTip";
import MetricDetailsButton from "../MetricDetailsButton";
import { averageOf, dateTimeFormat, phnomPenhDay } from "../formatters";
import { useContainerWidth } from "../chart-utils";
import {
  AnalyticsChartPlot,
  type AnalyticsPlotAnnotation,
  type AnalyticsPlotSeries,
} from "./AnalyticsChartPlot";
import SelectedBucketDetails from "./SelectedBucketDetails";
import SeriesKey from "./SeriesKey";
import { analyticsChartReducer, createAnalyticsChartState } from "./chart-state";
import { useEngagementBreakdown } from "./useEngagementBreakdown";

const METRICS: DashboardMetric[] = ["views", "visitors", "readerOpens", "downloads"];
const AGGREGATION_MODE: Record<DashboardMetric, "sum" | "max"> = {
  views: "sum",
  visitors: "max",
  readerOpens: "sum",
  downloads: "sum",
};

const rawSeries = (source: EngagementSeries, metric: DashboardMetric): TrendPoint[] =>
  metric === "readerOpens" ? (source.readerOpens ?? []) : source[metric];

function bucketLabel(bucket: string, grain: ChartGrain, locale: string): string {
  if (grain === "hour") return bucket.slice(11);
  const parsed = parseAnalyticsBucket(bucket, grain);
  if (!parsed) return bucket;
  return dateTimeFormat(locale, grain === "month" ? { month: "short" } : { month: "short", day: "numeric" }).format(
    parsed.start,
  );
}

export type EngagementAnalyticsProps = {
  series: EngagementSeries;
  prevSeries: EngagementSeries;
  annotations: Array<{ date: string; count: number; titles?: string[] }>;
  granularity: "hour" | "day";
  compare: boolean;
  filters: DashboardFilters;
  generatedAt: string;
};

/** One reusable V2 graph for views, visitors, reader opens, and downloads. */
export default function EngagementAnalytics({
  series,
  prevSeries,
  annotations,
  granularity,
  compare,
  filters,
  generatedAt,
}: EngagementAnalyticsProps) {
  const t = useTranslations("adminDashboard.engagement");
  const tKpi = useTranslations("adminDashboard.kpi");
  const tRange = useTranslations("adminDashboard.toolbar.range");
  const locale = useLocale();
  const { metric, selectMetric } = useMetricSelection();
  const [containerRef, width] = useContainerWidth(760);
  const defaultGrain = autoGrain(series.views.length, granularity);
  const [state, dispatch] = useReducer(
    analyticsChartReducer,
    { metric, grain: defaultGrain, compare },
    createAnalyticsChartState,
  );

  useEffect(() => {
    if (metric !== state.metric) dispatch({ type: "selectMetric", metric });
  }, [metric, state.metric]);

  const aggregate = useMemo(() => {
    const current = {} as Record<DashboardMetric, TrendPoint[]>;
    const previous = {} as Record<DashboardMetric, TrendPoint[]>;
    for (const key of METRICS) {
      current[key] = aggregateSeries(rawSeries(series, key), state.grain, AGGREGATION_MODE[key]);
      previous[key] = aggregateSeries(rawSeries(prevSeries, key), state.grain, AGGREGATION_MODE[key]);
    }
    return { current, previous };
  }, [series, prevSeries, state.grain]);

  const plotSeries: AnalyticsPlotSeries[] = (() => {
    if (state.comparison === "metrics") {
      return state.visibleSeries.map((key) => ({
        id: `${key}-current`,
        metric: key,
        label: t(`series.${key}`),
        points: aggregate.current[key],
      }));
    }
    const current: AnalyticsPlotSeries = {
      id: `${state.metric}-current`,
      metric: state.metric,
      label: t(`series.${state.metric}`),
      points: aggregate.current[state.metric],
    };
    return state.comparison === "previous"
      ? [
          current,
          {
            id: `${state.metric}-previous`,
            metric: state.metric,
            label: t("previousPeriodSeries", { series: t(`series.${state.metric}`) }),
            points: aggregate.previous[state.metric],
            comparison: true,
          },
        ]
      : [current];
  })();

  const plotAnnotations = useMemo<AnalyticsPlotAnnotation[]>(() => {
    const grouped = new Map<string, { count: number; titles: string[] }>();
    for (const annotation of annotations) {
      const date = state.grain === "hour" || state.grain === "day"
        ? annotation.date
        : analyticsBucketKeyFromDay(annotation.date.slice(0, 10), state.grain);
      if (!date) continue;
      const entry = grouped.get(date) ?? { count: 0, titles: [] };
      entry.count += annotation.count;
      entry.titles.push(...(annotation.titles ?? []));
      grouped.set(date, entry);
    }
    return [...grouped.entries()].map(([date, annotation]) => ({
      date,
      label: `${t("publishedAnnotation", { count: annotation.count })}${annotation.titles.length > 0 ? `: ${annotation.titles.slice(0, 3).join(", ")}` : ""}`,
    }));
  }, [annotations, state.grain, t]);

  const activePoints = aggregate.current[state.metric];
  const total = activePoints.reduce((sum, point) => sum + point.value, 0);
  const peak = activePoints.reduce<TrendPoint | null>(
    (best, point) => (!best || point.value > best.value ? point : best),
    null,
  );
  const height = width >= 640 ? 360 : width >= 480 ? 300 : 260;
  const collecting = state.metric === "readerOpens" && series.readerOpens === null;
  const comparisonLabel =
    state.comparison === "metrics"
      ? t("comparisonMetricsStatus")
      : state.comparison === "previous"
        ? t("comparisonPreviousStatus")
        : t("comparisonOffStatus");
  const summary = t("v2Summary", {
    series: t(`series.${state.metric}`),
    total,
    peak: peak?.value ?? 0,
    peakBucket: peak ? bucketLabel(peak.date, state.grain, locale) : "—",
  });

  const breakdownRequest = useMemo<EngagementBreakdownRequest | null>(() => {
    if (!state.selectedBucket) return null;
    return {
      metric: state.metric,
      grain: state.grain,
      bucket: state.selectedBucket,
      range: filters.range,
      from: filters.range === "custom" ? filters.from : undefined,
      to: filters.range === "custom" ? filters.to : undefined,
      contentType: filters.type,
      department: filters.dept,
      contentLanguage: filters.contentLanguage,
      asOf: generatedAt,
    };
  }, [
    state.selectedBucket,
    state.metric,
    state.grain,
    filters.range,
    filters.from,
    filters.to,
    filters.type,
    filters.dept,
    filters.contentLanguage,
    generatedAt,
  ]);
  const breakdown = useEngagementBreakdown(breakdownRequest);

  const selectGraphMetric = (next: DashboardMetric) => {
    dispatch({ type: "selectMetric", metric: next });
    selectMetric(next);
  };
  const selectPoint = ({ bucket, metric: pointMetric }: { bucket: string; metric: DashboardMetric }) => {
    if (pointMetric !== state.metric) selectGraphMetric(pointMetric);
    dispatch({ type: "selectBucket", bucket });
  };

  const selectedPoint = state.selectedBucket
    ? aggregate.current[state.metric].find((point) => point.date === state.selectedBucket)
    : undefined;
  const selectedLabel = state.selectedBucket
    ? bucketLabel(state.selectedBucket, state.grain, locale)
    : "";
  const seriesName = t(`series.${state.metric}`);
  const rangeName =
    filters.range === "custom" ? `${filters.from ?? ""} – ${filters.to ?? ""}` : tRange(filters.range);
  const nf = new Intl.NumberFormat(locale);
  const today = phnomPenhDay(generatedAt);
  const partialBucket =
    today === null || state.grain === "hour"
      ? null
      : state.grain === "day"
        ? today
        : analyticsBucketKeyFromDay(today, state.grain);
  const tableBuckets = Array.from(new Set(plotSeries.flatMap((item) => item.points.map((point) => point.date)))).sort();

  return (
    <div data-engagement-chart-version="v2" data-range={granularity}>
      <div className="dash-head">
        <div>
          <h2 className="dash-h">{t("chartTitle", { series: seriesName, range: rangeName })}</h2>
          <InfoTip label={tKpi("definitionOf", { metric: seriesName })} text={tKpi(`${state.metric}Def`)} />
        </div>
        <div>
          <MetricDetailsButton />
          <button
            type="button"
            aria-pressed={state.tableVisible}
            onClick={() => dispatch({ type: "toggleTable" })}
            className="dash-link"
          >
            {state.tableVisible ? t("hideTable") : t("showTable")}
          </button>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {collecting ? t("readerOpensCollecting") : summary} {comparisonLabel}
      </p>
      {activePoints.length > 0 && (
        <div className="dash-plot-facts">
          <div>
            <span>
              {t("average", { grain: state.grain })} <b>{averageOf(total, activePoints.length, nf)}</b>
            </span>
            {peak && peak.value > 0 && (
              <span>
                {t("best", { grain: state.grain })} <b>{nf.format(peak.value)}</b>,{" "}
                {bucketLabel(peak.date, state.grain, locale)}
              </span>
            )}
          </div>
          {/* Identity for the previous period. In "compare metrics" the
              checkboxes under the chart carry a line key each instead. */}
          {state.comparison === "previous" && (
            <ul aria-label={t("legendLabel")}>
              {plotSeries.map((item) => (
                <li key={item.id} className="dash-key">
                  <SeriesKey metric={item.metric} comparison={item.comparison} dashed={false} />
                  {item.comparison ? t("previousPeriod") : t("thisPeriod")}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div ref={containerRef} className="relative min-w-0">
        {activePoints.length === 0 ? (
          <div className="dash-none flex h-[260px] items-center justify-center text-center" role="status">
            {collecting ? t("readerOpensCollecting") : t("noChartData")}
          </div>
        ) : (
          <AnalyticsChartPlot
            width={width}
            height={height}
            series={plotSeries}
            annotations={plotAnnotations}
            selectedBucket={state.selectedBucket}
            partialBucket={partialBucket}
            changeLabel={t("changeRow")}
            label={t("chartLabel", { series: t(`series.${state.metric}`) })}
            description={`${summary} ${annotations.length > 0 ? t("publishCount", { count: annotations.length }) : ""}`}
            formatBucket={(bucket) => bucketLabel(bucket, state.grain, locale)}
            formatValue={(value) => new Intl.NumberFormat(locale, { notation: value >= 10_000 ? "compact" : "standard" }).format(value)}
            pointLabel={({ date, value, series: seriesLabel }) =>
              t("pointLabelV2", {
                date: bucketLabel(date, state.grain, locale),
                series: seriesLabel,
                value,
              })
            }
            onSelectPoint={selectPoint}
          />
        )}
      </div>

      <div className="dash-plot-foot">
        <div className="dash-choices" role="group" aria-label={t("grainLabel")}>
          {CHART_GRAINS.filter((grain) => granularity === "hour" ? grain === "hour" : grain !== "hour").map((grain) => (
            <button
              key={grain}
              type="button"
              aria-pressed={state.grain === grain}
              onClick={() => dispatch({ type: "setGrain", grain })}
              className="dash-choice"
            >
              {t(`grain.${grain}`)}
            </button>
          ))}
        </div>
        <div className="dash-choices">
          <button
            type="button"
            aria-pressed={state.comparison === "metrics"}
            onClick={() =>
              dispatch({
                type: "setComparison",
                comparison: state.comparison === "metrics" ? state.defaultComparison : "metrics",
              })
            }
            className="dash-choice"
          >
            {t("compareMetrics")}
          </button>
          <button type="button" onClick={() => dispatch({ type: "reset" })} className="dash-choice">
            {t("resetChart")}
          </button>
        </div>
      </div>

      {state.comparison === "metrics" && (
        <fieldset className="mt-2 flex flex-wrap items-center gap-x-6" aria-label={t("advancedSeries")}>
          {METRICS.map((key) => {
            const checked = state.visibleSeries.includes(key);
            return (
              <label key={key} className="dash-check">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={key === state.metric || (!checked && state.visibleSeries.length >= 3)}
                  onChange={() => dispatch({ type: "toggleSeries", metric: key })}
                />
                <SeriesKey metric={key} />
                {t(`series.${key}`)}
              </label>
            );
          })}
        </fieldset>
      )}
      {state.metric === "visitors" && (state.grain === "week" || state.grain === "month") && (
        <p className="dash-small mt-2">{t("visitorRollupNote")}</p>
      )}

      {state.tableVisible && (
        <div className="dash-scroll mt-4 max-h-80 overflow-y-auto" tabIndex={0}>
          <table className="dash-table">
            <caption className="sr-only">{t("dataTableCaption", { summary })}</caption>
            <thead className="sticky top-0 bg-bg-surface">
              <tr>
                <th scope="col">{t("date")}</th>
                {plotSeries.map((item) => (
                  <th key={item.id} scope="col">{item.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableBuckets.map((bucket) => (
                <tr key={bucket}>
                  <th scope="row">{bucketLabel(bucket, state.grain, locale)}</th>
                  {plotSeries.map((item) => (
                    <td key={item.id}>{nf.format(item.points.find((point) => point.date === bucket)?.value ?? 0)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <SelectedBucketDetails
        bucketLabel={selectedLabel}
        metricLabel={t(`series.${state.metric}`)}
        plottedValue={selectedPoint?.value ?? 0}
        selected={Boolean(state.selectedBucket)}
        expanded={state.detailsExpanded}
        onExpandedChange={(expanded) => dispatch({ type: "setDetailsExpanded", expanded })}
        onClear={() => dispatch({ type: "selectBucket", bucket: null })}
        load={breakdown}
      />
    </div>
  );
}
