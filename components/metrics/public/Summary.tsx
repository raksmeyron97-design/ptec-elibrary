import { useLocale, useTranslations } from "next-intl";
import { dateTimeFormat, middayOf, numberFormat } from "@/components/admin/dashboard/formatters";
import { daysIn } from "@/lib/metrics/series";
import { MEASURES, type MetricsKind, type PublicMetrics } from "@/lib/metrics/types";

export const SUMMARY_ID = "metrics-summary";

const MONTH_DAYS = 30.44;

/** The totals since the record was added. */
export default function Summary({ kind, metrics, enough, articles }: {
  kind: MetricsKind;
  metrics: PublicMetrics;
  enough: boolean;
  /** A journal's published articles in the library. */
  articles?: number;
}) {
  const t = useTranslations("publicMetrics.summary");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const { totals, countries, since, today } = metrics;

  const months = daysIn({ from: since, to: today }) / MONTH_DAYS;
  const monthly = Math.round(totals.views / months);
  const figures = [
    ...MEASURES[kind].map((key) => ({
      key,
      number: nf.format(totals[key]),
      note: !enough
        ? null
        : key !== "views"
          ? t("ofViews", { percent: nf.format(Math.round((totals[key] / totals.views) * 100)) })
          // A record of a few weeks has no month to average over.
          : months >= 2 && monthly > 0 ? t("monthly", { n: nf.format(monthly) }) : null,
    })),
    ...(countries.parts.length > 0
      ? [{ key: "countries", number: nf.format(countries.parts.length), note: t("countriesNote") }]
      : []),
    ...(articles === undefined ? [] : [{ key: "articles", number: nf.format(articles), note: t("articlesNote") }]),
  ];

  return (
    <section id={SUMMARY_ID} className="bkm-summary" aria-labelledby={`${SUMMARY_ID}-title`}>
      <h2 id={`${SUMMARY_ID}-title`}>{t("title")}</h2>
      <p>{t("since", { kind, date: dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(middayOf(since)) })}</p>
      <dl data-few={figures.length < 3 || undefined}>
        {figures.map((f) => (
          <div key={f.key}>
            <dt>{t(f.key)}</dt>
            <dd className="bkm-number">{f.number}</dd>
            {f.note && <dd className="bkm-note">{f.note}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}
