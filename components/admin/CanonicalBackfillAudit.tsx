import { getLocale, getTranslations } from "next-intl/server";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { nothingLost } from "@/components/admin/data-quality/checks";
import { Check } from "@/components/admin/insights/parts";
import type { CanonicalBackfillReconciliation } from "@/lib/admin/canonical-backfill";

// Read-only integrity check of the canonical-model backfills (migrations
// 0104–0109): per domain, the legacy source count vs the count the backfill
// produced. Before the migrations are applied `rows` is empty, which is shown
// as an "apply migration" hint rather than a false "healthy".

export default async function CanonicalBackfillAudit({ data }: { data: CanonicalBackfillReconciliation }) {
  const [t, locale] = await Promise.all([getTranslations("adminDataQuality.backfill"), getLocale()]);
  const nf = numberFormat(locale);
  const available = data.rows.length > 0;
  const drifting = data.rows.filter((row) => row.gap !== 0).length;

  return (
    <Check
      title={t("title")}
      note={t("subtitle")}
      ok={nothingLost(data)}
      result={!available ? t("unknown") : drifting === 0 ? t("healthy") : t("drift", { count: nf.format(drifting) })}
    >
      {!available ? (
        <p>{t("unavailable")}</p>
      ) : (
        <>
          <p>{t("footnote")}</p>
          <div className="ains-overflow">
            <table className="adm-table">
              <thead>
                <tr>
                  <th scope="col">{t("colDomain")}</th>
                  <th scope="col" className="ains-num">{t("colLegacy")}</th>
                  <th scope="col" className="ains-num">{t("colCanonical")}</th>
                  <th scope="col" className="ains-num">{t("colGap")}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.domain}>
                    {/* Domains come straight from the database view. */}
                    <th scope="row">{t.has(`domain.${row.domain}`) ? t(`domain.${row.domain}`) : row.domain}</th>
                    <td className="ains-num">{nf.format(row.legacyCount)}</td>
                    <td className="ains-num">{nf.format(row.canonicalCount)}</td>
                    <td className="ains-num">
                      <span className={`adm-word adm-word--${row.gap === 0 ? "ok" : "bad"}`}>{nf.format(row.gap)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Check>
  );
}
