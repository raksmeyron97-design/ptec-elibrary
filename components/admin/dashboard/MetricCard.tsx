"use client";

import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import type { TrendInfo, DashboardMetric } from "@/lib/admin/dashboard-shared";
import type { TrendPoint } from "@/lib/admin/dashboard";
import { useMetricSelection } from "./MetricSelection";
import { Change } from "./Figure";
import SparkLine from "./SparkLine";

/** The metric's one colour, on its figure, its line and the chart below. */
const ACCENT = {
  visitors: "visitors",
  views: "views",
  readerOpens: "reader",
  downloads: "downloads",
} as const satisfies Record<DashboardMetric, string>;

export type MetricCardData = {
  metric: DashboardMetric;
  value: number;
  formattedValue: string;
  trend: TrendInfo | null;
  previous: number | null;
  formattedPrevious: string | null;
  spark: TrendPoint[] | null;
  /** Instrumentation newer than the selected period, so no honest comparison. */
  collecting: boolean;
};

/**
 * One of the Overview's four measures. The whole of it is a button that picks
 * what the chart below draws. The previous period's value is spoken and shown
 * on hover; the change beside the figure is what the eye needs.
 */
export default function MetricCard({
  data,
  title,
  definition,
  collectingLabel,
  noComparisonLabel,
}: {
  data: MetricCardData;
  title: string;
  definition: string;
  collectingLabel: string;
  /** `null` when the row says it once beneath itself. By default the measure
   *  says it, because in a mixed row the sentence tells the measures apart. */
  noComparisonLabel?: string | null;
}) {
  const t = useTranslations("adminDashboard.kpi");
  const { metric: selected, selectMetric } = useMetricSelection();
  const accent = ACCENT[data.metric];
  const compared = data.trend && data.trend.mode !== "hidden";
  const previous = data.formattedPrevious === null ? null : t("previously", { value: data.formattedPrevious });
  const sentence = data.collecting
    ? collectingLabel
    : compared
      ? null
      : noComparisonLabel === undefined
        ? t("noComparison")
        : noComparisonLabel;

  return (
    <button
      type="button"
      aria-pressed={selected === data.metric}
      title={[definition, previous].filter(Boolean).join(" ")}
      onClick={() => selectMetric(data.metric)}
      className="dash-measure"
      style={
        {
          "--c": `var(--ptec-series-${accent})`,
          "--c-ink": `var(--ptec-series-${accent}-ink)`,
        } as CSSProperties
      }
    >
      <span className="dash-measure-name">{title}</span>
      <span className="dash-figure-num">
        <span>{data.formattedValue}</span>
        {!data.collecting && <Change trend={data.trend} />}
      </span>
      {!data.collecting && previous && <span className="sr-only">{previous}</span>}
      {sentence && <span className="dash-small">{sentence}</span>}
      <span className="dash-measure-line">
        {!data.collecting && data.spark && <SparkLine points={data.spark} accent={accent} height={34} fluid />}
      </span>
    </button>
  );
}
