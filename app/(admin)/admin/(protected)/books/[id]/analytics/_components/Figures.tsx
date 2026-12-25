import { useLocale, useTranslations } from "next-intl";
import { dateTimeFormat, middayOf, numberFormat } from "@/components/admin/dashboard/formatters";
import type { ContentMetrics } from "@/lib/metrics/types";

/** The four numbers under the band. */
export default function Figures({ metrics }: { metrics: ContentMetrics }) {
  const t = useTranslations("adminBookAnalytics.figures");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const { totals, reading } = metrics;
  const ofViews = (n: number) =>
    totals.views > 0 ? t("ofViews", { percent: nf.format(Math.round((n / totals.views) * 100)) }) : t("noViews");

  const figures = [
    {
      key: "views",
      number: nf.format(totals.views),
      note: t("since", {
        date: dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(middayOf(metrics.since)),
      }),
    },
    { key: "opened", number: nf.format(totals.opens), note: ofViews(totals.opens) },
    { key: "downloads", number: nf.format(totals.downloads), note: ofViews(totals.downloads) },
    reading
      ? {
          key: "finished",
          number: nf.format(reading.finished),
          note: t("ofReaders", { percent: nf.format(Math.round((reading.finished / reading.readers) * 100)) }),
        }
      : { key: "finished", number: "–", note: t("fewReaders") },
  ];

  return (
    <dl className="cma-figures">
      {figures.map((f) => (
        <div key={f.key}>
          <dt>{t(f.key)}</dt>
          <dd className="cma-number">{f.number}</dd>
          <dd className="cma-note">{f.note}</dd>
        </div>
      ))}
    </dl>
  );
}
