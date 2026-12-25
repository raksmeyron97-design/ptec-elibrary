import { useLocale, useTranslations } from "next-intl";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { metricSectionId } from "@/lib/metrics/sections";
import { MIN_GROUP, type PublicMetrics } from "@/lib/metrics/types";

/** What the figures count, how fresh they are, and what is never shown. */
export default function AboutFigures({ metrics }: { metrics: PublicMetrics }) {
  const t = useTranslations("bookMetrics.about");
  const min = numberFormat(useLocale()).format(MIN_GROUP);
  return (
    <section id={metricSectionId("how")} className="cmp-section" aria-labelledby="metrics-how-title">
      <h2 id="metrics-how-title">{t("title")}</h2>
      <dl className="cmp-how">
        <div>
          <dt>{t("views")}</dt>
          <dd>{t("viewsText")}</dd>
        </div>
        <div>
          <dt>{t("fresh")}</dt>
          <dd>{t("freshText")}</dd>
        </div>
        <div>
          <dt>{t("privacy")}</dt>
          <dd>
            {t("privacyText", { min })}
            {metrics.reading && ` ${t("readingText")}`}
          </dd>
        </div>
      </dl>
    </section>
  );
}
