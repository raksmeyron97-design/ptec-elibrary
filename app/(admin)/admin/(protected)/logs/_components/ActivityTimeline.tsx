"use client";

// Activity over time. Every value is a server-side aggregate over the chosen
// dates (lib/admin/activity-log), never the rows the table happens to show.

import { useTranslations } from "next-intl";
import TimelineChart from "@/components/admin/insights/TimelineChart";
import { dateTimeFormat, numberFormat } from "@/components/admin/dashboard/formatters";
import type { ActivityAnalytics } from "@/lib/admin/activity-log";
import type { TimelineBucket } from "@/lib/admin/activity-log-shared";
import { SERIES } from "./logs-ui";

const SERIES_KEYS = ["views", "downloads", "security"] as const;
const LEGEND = { views: "legendViews", downloads: "legendDownloads", security: "legendSecurity" } as const;

function bucketLabel(iso: string, bucket: TimelineBucket, locale: string): string {
  return dateTimeFormat(
    locale,
    bucket === "hour" ? { hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short" },
  ).format(new Date(iso));
}

export default function ActivityTimeline({
  analytics, locale, rangeLabel, running,
}: {
  analytics: ActivityAnalytics;
  locale: string;
  rangeLabel: string;
  /** The dates end now, so the last point is still being counted. */
  running: boolean;
}) {
  const t = useTranslations("adminLogs.chart");
  const nf = numberFormat(locale);
  const points = analytics.timeline;
  const total = (key: (typeof SERIES_KEYS)[number]) => nf.format(points.reduce((sum, point) => sum + point[key], 0));
  const labels = points.map((point) => bucketLabel(point.start, analytics.bucket, locale));
  const bucket = t(`bucket.${analytics.bucket}`);

  const all = points.map((point) => point.views + point.downloads + point.security);
  const peak = all.indexOf(Math.max(0, ...all));

  return (
    <TimelineChart
      title={t("title")}
      note={t("subtitle", { bucket, range: rangeLabel })}
      rest={
        peak >= 0 && all[peak] > 0
          ? t("peak", {
              when: labels[peak],
              readout: t("readout", {
                views: nf.format(points[peak].views),
                downloads: nf.format(points[peak].downloads),
                security: nf.format(points[peak].security),
              }),
            })
          : undefined
      }
      summary={t("srSummary", {
        range: rangeLabel,
        bucket,
        buckets: points.length,
        views: total("views"),
        downloads: total("downloads"),
        security: total("security"),
      })}
      labels={labels}
      timeName={t("time")}
      series={SERIES_KEYS.map((key) => ({ key, name: t(LEGEND[key]), stroke: SERIES[key], values: points.map((point) => point[key]) }))}
      running={running}
      empty={t("empty")}
      words={{ show: t("show"), hide: t("hide"), legend: t("legend"), keys: t("keys") }}
    />
  );
}
