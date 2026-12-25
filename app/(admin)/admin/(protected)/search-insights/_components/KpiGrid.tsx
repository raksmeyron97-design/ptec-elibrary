import { getLocale, getTranslations } from "next-intl/server";
import { Figures } from "@/components/admin/insights/parts";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { percentChange, type SearchKpis } from "@/lib/admin/search-insights-shared";

/**
 * The five headline measures. Formulas live in
 * lib/admin/search-insights-shared.ts (`computeKpis`) and are documented
 * there; a rate that cannot be calculated renders as "–", never as 0%.
 *
 * The line under a rate says what it was, not by how many percent a percentage
 * changed. A count with nothing before it gets no comparison: "+100%" against
 * an empty period is worse than no number.
 */
export default async function KpiGrid({
  kpis,
  previous,
  days,
}: {
  kpis: SearchKpis;
  previous: SearchKpis | null;
  days: number;
}) {
  const [t, locale] = await Promise.all([getTranslations("adminSearchInsights.kpi"), getLocale()]);
  const nf = numberFormat(locale);
  const pct = (value: number | null) => (value === null ? "–" : `${nf.format(value)}%`);
  const was = (value: number | null | undefined) =>
    value === null || value === undefined ? t("selectedPeriod") : t("was", { value: pct(value) });
  const change = previous ? percentChange(kpis.searches, previous.searches) : null;

  return (
    <Figures
      label={t("aria")}
      items={[
        {
          key: "searches",
          number: nf.format(kpis.searches),
          label: t("searches"),
          note:
            change === null || !previous
              ? t("selectedPeriod")
              : t("changeFrom", { change: `${change > 0 ? "+" : ""}${nf.format(change)}%`, count: nf.format(previous.searches) }),
        },
        { key: "success", number: pct(kpis.successRate), label: t("successRate"), note: was(previous?.successRate) },
        { key: "zero", number: pct(kpis.zeroResultRate), label: t("zeroRate"), note: was(previous?.zeroResultRate) },
        { key: "click", number: pct(kpis.clickRate), label: t("clickRate"), note: was(previous?.clickRate) },
        { key: "day", number: nf.format(kpis.avgPerDay), label: t("perDay"), note: t("overDays", { days: nf.format(days) }) },
      ]}
    />
  );
}
