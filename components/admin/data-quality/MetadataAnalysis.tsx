import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { BarList, SectionHead } from "@/components/admin/insights/parts";
import type { MetadataQualityTier } from "@/lib/admin/thesis-metadata-quality";
import type { QualityReport } from "@/lib/admin/metadata-quality-report";

/** How many fields to draw before the rest folds into one line. */
const VISIBLE_FIELDS = 9;

/**
 * Tier is a STATE (how healthy is this record), not an identity, so it wears
 * the reserved status tokens rather than a categorical hue, and every bar
 * carries its label and count as text.
 */
export const TIER_COLOR: Record<MetadataQualityTier, string> = {
  complete: "var(--ptec-success)",
  good: "var(--ptec-series-views)",
  needs_review: "var(--ptec-amber)",
  incomplete: "var(--ptec-danger)",
};

/**
 * The analysis half of Data Quality: what is missing across the whole
 * collection, and what to fill in first. Every line is a link to exactly the
 * records it counts.
 */
export default async function MetadataAnalysis({
  report,
  queueHref,
}: {
  report: QualityReport;
  queueHref: (filter: Record<string, string>) => string;
}) {
  const [t, locale] = await Promise.all([getTranslations("adminDataQuality"), getLocale()]);
  const nf = numberFormat(locale);
  const visible = report.fields.slice(0, VISIBLE_FIELDS);
  const hidden = report.fields.slice(VISIBLE_FIELDS);
  // The bar encodes IMPACT, because impact is what the list is sorted by, and
  // is scaled against the largest one: at a few points every bar would
  // otherwise be a stub.
  const scale = Math.max(0.1, ...visible.map((field) => field.impact));
  const share = (count: number) => (report.scoredCount > 0 ? (count / report.scoredCount) * 100 : 0);
  const fieldLabel = (field: { key: string; label: string }) =>
    t.has(`fields.${field.key}`) ? t(`fields.${field.key}`) : field.label;

  return (
    <div className="ains-two">
      <section aria-labelledby="quality-fields">
        <SectionHead id="quality-fields" title={t("analysis.fieldsTitle")} note={t("analysis.fieldsHint")} />
        {visible.length === 0 ? (
          <p className="ains-none">{t("analysis.fieldsEmpty")}</p>
        ) : (
          <>
            <p className="ains-note">
              {t("analysis.topFix", {
                field: fieldLabel(visible[0]),
                percent: nf.format(report.averageCompleteness),
                target: nf.format(Math.min(100, Math.round((report.averageCompleteness + visible[0].impact) * 10) / 10)),
              })}
            </p>
            <ol className="ains-rank">
              {visible.map((field) => (
                <li key={field.key}>
                  <Link href={queueHref({ field: field.key })} scroll={false} className="ains-rank-name">
                    {fieldLabel(field)}
                  </Link>
                  <small>{t("analysis.recordCount", { count: nf.format(field.count) })}</small>
                  <b>{t("analysis.impactPoints", { points: nf.format(field.impact) })}</b>
                  <i style={{ width: `${Math.max(1, (field.impact / scale) * 100)}%` }} aria-hidden="true" />
                </li>
              ))}
            </ol>
            {hidden.length > 0 && (
              <p className="ains-sub">
                {t("analysis.fieldsMore", {
                  count: nf.format(hidden.length),
                  records: nf.format(hidden.reduce((sum, field) => sum + field.count, 0)),
                })}
              </p>
            )}
          </>
        )}
      </section>

      <div className="ains-side">
        <section aria-labelledby="quality-tiers">
          <SectionHead id="quality-tiers" title={t("analysis.tiersTitle")} />
          <BarList
            items={report.tiers.map((tier) => ({
              key: tier.tier,
              name: t(`tier.${tier.tier}`),
              detail: t(`tierRange.${tier.tier}`),
              value: nf.format(tier.count),
              percent: share(tier.count),
              color: TIER_COLOR[tier.tier],
              href: tier.count > 0 ? queueHref({ tier: tier.tier }) : undefined,
            }))}
          />
        </section>
        <section aria-labelledby="quality-types">
          <SectionHead id="quality-types" title={t("analysis.typesTitle")} />
          <BarList
            items={(["book", "research"] as const).map((type) => ({
              key: type,
              name: t(type === "book" ? "metrics.books" : "metrics.theses"),
              detail: nf.format(report.byType[type].count),
              value: `${nf.format(report.byType[type].average)}%`,
              percent: report.byType[type].average,
              href: report.byType[type].count > 0 ? queueHref({ type }) : undefined,
            }))}
          />
        </section>
      </div>
    </div>
  );
}
