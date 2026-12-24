import type { DashboardMetric } from "@/lib/admin/dashboard-shared";
import { ANALYTICS_CHART_TOKENS, METRIC_CHART_STYLE } from "./chart-tokens";

/**
 * The identity key for one line: a short stroke in the series colour, drawn
 * with that series' actual dash pattern.
 *
 * A legend has to mirror the mark it stands for — a filled dot next to a
 * dashed line tells the reader the wrong thing.
 * Every key on the dashboard comes from here so the two can never drift.
 */
export default function SeriesKey({
  metric,
  comparison = false,
  dashed = true,
}: {
  metric: DashboardMetric;
  /** The previous period: solid grey, on every metric. */
  comparison?: boolean;
  /** False where the plot draws this series solid (a lone metric line). */
  dashed?: boolean;
}) {
  const style = METRIC_CHART_STYLE[metric];
  return (
    <svg width="16" height="8" viewBox="0 0 16 8" aria-hidden="true" className="shrink-0">
      <line
        x1="0"
        y1="4"
        x2="16"
        y2="4"
        stroke={comparison ? ANALYTICS_CHART_TOKENS.previous : style.stroke}
        strokeWidth="2.5"
        strokeDasharray={dashed && !comparison ? style.dash : undefined}
        strokeLinecap="round"
      />
    </svg>
  );
}
