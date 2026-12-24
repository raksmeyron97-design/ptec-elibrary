import { getTranslations, getLocale } from "next-intl/server";
import type { OverviewData, HealthPulseData, ActionItem, TopContentRow } from "@/lib/admin/intelligence";
import type { DashboardFilters, DashboardMetric } from "@/lib/admin/dashboard-shared";
import { serializeDashboardFilters } from "@/lib/admin/dashboard-shared";
import MetricCard, { type MetricCardData } from "./MetricCard";
import { numberFormat } from "./formatters";
import MetricDetailsDrawer, {
  type HealthDetailPayload,
  type MetricDetailPayload,
} from "./MetricDetailsDrawer";

const METRICS: DashboardMetric[] = ["visitors", "views", "readerOpens", "downloads"];

/** Reader opens are nullable while the event is still collecting. */
const seriesOf = (metric: DashboardMetric, src: OverviewData["engagement"]["series"]) =>
  metric === "readerOpens" ? src.readerOpens : src[metric === "visitors" ? "visitors" : metric];

/** Which full report a metric's drawer links out to. */
const REPORT_TARGET: Record<DashboardMetric, DashboardFilters["view"]> = {
  visitors: "audience",
  views: "content",
  readerOpens: "content",
  downloads: "content",
};

/** Which action-centre modules are worth surfacing next to which metric. */
const METRIC_ALERT_MODULES: Record<DashboardMetric, string[]> = {
  visitors: ["search"],
  views: ["content", "search"],
  readerOpens: ["storage", "content"],
  downloads: ["storage"],
};

/** Which content column a metric's "top content" list should rank by. */
const METRIC_FIELD: Record<DashboardMetric, keyof Pick<TopContentRow, "views" | "visitors" | "readerOpens" | "downloads">> =
  {
    visitors: "visitors",
    views: "views",
    readerOpens: "readerOpens",
    downloads: "downloads",
  };

/**
 * The four engagement measures, which are also the chart's switch, and the
 * details drawer. Every payload the drawer needs is built here on the server
 * (already in the reader's language), so opening it asks for nothing.
 */
export default async function ExecutivePulse({
  data,
  health,
  actions,
  filters,
  rangeLabel,
}: {
  data: OverviewData;
  health: HealthPulseData | null;
  actions: ActionItem[];
  filters: DashboardFilters;
  rangeLabel: string;
}) {
  // Four independent lookups: awaiting them in sequence made the card row
  // wait for four round trips it never needed.
  const [t, tHealth, tActions, typeLabels, locale] = await Promise.all([
    getTranslations("adminDashboard.kpi"),
    getTranslations("adminDashboard.health"),
    getTranslations("adminDashboard.actionCenter"),
    getTranslations("adminDashboard.toolbar"),
    getLocale(),
  ]);
  const nf = numberFormat(locale);

  const { kpis, engagement, topContent } = data;

  const link = (view: DashboardFilters["view"]) => {
    const s = serializeDashboardFilters({ ...filters, view });
    return s ? `/admin?${s}` : "/admin";
  };

  const datumOf = (metric: DashboardMetric) => {
    switch (metric) {
      case "visitors":
        return kpis.uniqueVisitors;
      case "views":
        return kpis.detailViews;
      case "readerOpens":
        return kpis.readerOpens;
      case "downloads":
        return kpis.downloads;
    }
  };

  const cardData = (metric: DashboardMetric): MetricCardData => {
    const d = datumOf(metric);
    const collecting = Boolean(d.collecting);
    return {
      metric,
      value: d.value,
      formattedValue: nf.format(d.value),
      trend: collecting ? null : d.trend,
      previous: d.trend?.previous ?? null,
      formattedPrevious:
        collecting || d.trend?.previous === undefined || d.trend.mode === "hidden"
          ? null
          : nf.format(d.trend.previous),
      spark: collecting ? null : d.spark,
      collecting,
    };
  };

  /* Said once, not four times.

     Every card carried its own "No previous-period baseline to compare
     against." line, and the case where one card lacks a baseline is almost
     always the case where all four do — a first deployment, a widened range,
     a fresh filter. The result was the same 47-character sentence repeated
     across the row, taking about a quarter of each card's height to say one
     thing. The notice moves under the row when it applies to the WHOLE row;
     a mixed row (some cards comparable, some not) keeps it per-card, because
     there the sentence is telling those cards apart. */
  const rowCards = METRICS.map(cardData);
  const noComparisonEverywhere = rowCards.every(
    (c) => !c.collecting && (!c.trend || c.trend.mode === "hidden"),
  );

  const detailPayload = (metric: DashboardMetric): MetricDetailPayload => {
    const d = datumOf(metric);
    const field = METRIC_FIELD[metric];
    const top = [...topContent]
      .filter((r) => r[field] > 0)
      .sort((a, b) => b[field] - a[field])
      .slice(0, 5)
      .map((r) => ({
        key: `${r.type}:${r.id}`,
        title: r.title,
        href: r.editHref,
        value: nf.format(r[field]),
        secondary: typeLabels(`type.${r.type}`),
      }));

    const modules = METRIC_ALERT_MODULES[metric];
    const alerts = actions
      .filter((a) => modules.includes(a.module))
      .slice(0, 3)
      .map((a) => ({
        key: a.key,
        label: tActions(`items.${a.key}`, { count: a.count }),
        href: a.href,
        severity: a.severity,
        // Localised here, on the server, so the drawer can name the severity
        // rather than encoding it as a colour a screen reader cannot read.
        severityLabel: tActions(`severity.${a.severity}`),
      }));

    const previous = d.trend?.previous;
    const change =
      d.collecting || !d.trend || d.trend.mode === "hidden"
        ? null
        : d.trend.mode === "percent"
          ? d.trend.value
          : d.trend.value;

    return {
      title: t(`${metric}Title`),
      definition: t(`${metric}Def`),
      value: nf.format(d.value),
      previous: previous === undefined || d.collecting ? null : nf.format(previous),
      change,
      changeDirection: d.collecting || !d.trend || d.trend.mode === "hidden" ? null : d.trend.direction,
      series: seriesOf(metric, engagement.series) ?? [],
      prevSeries: filters.compare ? (seriesOf(metric, engagement.prevSeries) ?? null) : null,
      top,
      alerts,
      reportHref: link(REPORT_TARGET[metric]),
      reportLabel: t("openFullReport"),
      limitation: metric === "visitors" ? t("visitorsLimitation") : d.collecting ? t("collectingLimitation") : null,
    };
  };

  const metricPayloads = {
    visitors: detailPayload("visitors"),
    views: detailPayload("views"),
    readerOpens: detailPayload("readerOpens"),
    downloads: detailPayload("downloads"),
  } satisfies Record<DashboardMetric, MetricDetailPayload>;

  const healthPayload: HealthDetailPayload = {
    title: tHealth("title"),
    level: tHealth(`levelLong.${health?.level ?? "unknown"}`),
    checks: (health?.checks ?? []).map((c) => ({
      key: c.key,
      label: tHealth(`check.${c.key}`),
      levelLabel: tHealth(`checkLevel.${c.level}`),
      level: c.level,
      detail:
        c.level === "unknown"
          ? tHealth(`checkUnknown.${c.key}`, { sample: c.sample ?? 0 })
          : tHealth(`checkDetail.${c.key}`, { value: c.value ?? 0, sample: c.sample ?? 0 }),
      href: c.href,
    })),
    reportHref: link("system"),
    reportLabel: tHealth("openSystemReport"),
  };

  return (
    <section aria-label={t("sectionLabel", { range: rangeLabel })}>
      <div role="group" aria-label={t("chooseMeasure")} className="dash-measures">
        {rowCards.map((card) => (
          <MetricCard
            key={card.metric}
            data={card}
            title={t(`${card.metric}Title`)}
            definition={t(`${card.metric}Def`)}
            collectingLabel={t("collecting")}
            noComparisonLabel={noComparisonEverywhere ? null : t("noComparison")}
          />
        ))}
      </div>
      {noComparisonEverywhere && filters.compare && <p className="dash-small mb-4">{t("noComparison")}</p>}

      <MetricDetailsDrawer metrics={metricPayloads} health={healthPayload} />
    </section>
  );
}
