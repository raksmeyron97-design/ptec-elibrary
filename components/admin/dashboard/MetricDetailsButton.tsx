"use client";

import { useTranslations } from "next-intl";
import { useMetricSelection } from "./MetricSelection";

/** Opens the drawer for the measure the chart is showing. */
export default function MetricDetailsButton() {
  const t = useTranslations("adminDashboard.kpi");
  const { metric, openDetails } = useMetricSelection();
  return (
    <button type="button" onClick={() => openDetails(metric)} className="dash-link">
      {t("details")}
    </button>
  );
}
