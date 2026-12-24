import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import type { SearchOpportunity } from "@/lib/admin/dashboard-shared";
import DashPanel from "./DashPanel";
import OpportunityActions from "./OpportunityActions";
import { numberFormat } from "./formatters";

/** The status vocabulary the rest of the dashboard uses. */
const KIND_STATUS: Record<SearchOpportunity["kind"], string> = {
  zeroResult: "dash-status--crit",
  lowCoverage: "dash-status--warn",
  lowClickThrough: "dash-status--info",
};

/**
 * What readers looked for and did not find. Every row carries the numbers that
 * justify its recommendation — searches, matching resources, click-through —
 * so the panel never advises "add a resource" without showing why. Terms are
 * `dir="auto"` because Khmer and English queries share the list.
 */
export default async function SearchOpportunityPanel({
  opportunities,
  rangeLabel,
  searchHref,
}: {
  opportunities: SearchOpportunity[];
  rangeLabel: string;
  searchHref: string;
}) {
  const [t, locale] = await Promise.all([
    getTranslations("adminDashboard.opportunities"),
    getLocale(),
  ]);
  const nf = numberFormat(locale);

  return (
    <DashPanel
      id="opportunities"
      title={t("title")}
      note={t("subtitle", { range: rangeLabel })}
      inTab
      action={
        <Link href={searchHref} className="dash-link">
          {t("viewAll")}
        </Link>
      }
    >
      {opportunities.length === 0 ? (
        <p className="dash-none">
          {t("emptyTitle")}. {t("emptyHint")}
        </p>
      ) : (
        <ul className="dash-list">
          {opportunities.map((o) => (
            <li key={o.term} className="dash-item">
              <div className="dash-item-main">
                <p className="dash-item-title">
                  <span dir="auto">{o.term}</span>
                  <span className={`${KIND_STATUS[o.kind]} dash-state ms-3`}>{t(`kind.${o.kind}`)}</span>
                  {o.trending && <span className="dash-up ms-3">{t("trending")}</span>}
                </p>
                {/* The numbers behind the advice. */}
                <p className="dash-small">
                  {t("evidence.searches")} {nf.format(o.searches)} · {t("evidence.results")}{" "}
                  {o.avgResults === null ? "–" : nf.format(o.avgResults)} · {t("evidence.ctr")}{" "}
                  {o.ctrPct === null ? "–" : `${o.ctrPct}%`}
                </p>
                <p className="dash-small">{t(`recommend.${o.kind}`)}</p>
              </div>
              <OpportunityActions term={o.term} kind={o.kind} />
            </li>
          ))}
        </ul>
      )}
      <p className="dash-small mt-2">{t("methodology")}</p>
    </DashPanel>
  );
}
