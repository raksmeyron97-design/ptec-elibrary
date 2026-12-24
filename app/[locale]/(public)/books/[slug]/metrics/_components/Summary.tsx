import { useLocale, useTranslations } from "next-intl";
import { dateTimeFormat, middayOf, numberFormat } from "@/components/admin/dashboard/formatters";
import { daysIn } from "@/lib/metrics/series";
import type { PublicMetrics } from "@/lib/metrics/types";

export const SUMMARY_ID = "metrics-summary";

const MONTH_DAYS = 30.44;

/** The four totals since the book was added. */
export default function Summary({ metrics, enough }: { metrics: PublicMetrics; enough: boolean }) {
  const t = useTranslations("bookMetrics.summary");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const { totals, countries, since, today } = metrics;

  const months = daysIn({ from: since, to: today }) / MONTH_DAYS;
  const monthly = Math.round(totals.views / months);
  const ofViews = (n: number) =>
    enough ? t("ofViews", { percent: nf.format(Math.round((n / totals.views) * 100)) }) : null;
  const figures = [
    // A book of a few weeks has no month to average over.
    { key: "views", number: nf.format(totals.views), note: enough && months >= 2 && monthly > 0 ? t("monthly", { n: nf.format(monthly) }) : null },
    { key: "opens", number: nf.format(totals.opens), note: ofViews(totals.opens) },
    { key: "downloads", number: nf.format(totals.downloads), note: ofViews(totals.downloads) },
    ...(countries.parts.length > 0
      ? [{ key: "countries", number: nf.format(countries.parts.length), note: t("countriesNote") }]
      : []),
  ];

  return (
    <section id={SUMMARY_ID} className="bkm-summary" aria-labelledby={`${SUMMARY_ID}-title`}>
      <h2 id={`${SUMMARY_ID}-title`}>{t("title")}</h2>
      <p>{t("since", { date: dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(middayOf(since)) })}</p>
      <dl>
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
