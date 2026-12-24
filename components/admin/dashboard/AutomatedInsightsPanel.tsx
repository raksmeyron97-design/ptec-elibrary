import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { Insight, InsightSeverity } from "@/lib/admin/insights";
import DashPanel from "./DashPanel";

const PRIORITY: Record<InsightSeverity, { key: string; status: string }> = {
  positive: { key: "opportunity", status: "dash-status--ok" },
  warning: { key: "warning", status: "dash-status--warn" },
  info: { key: "information", status: "dash-status--info" },
};

/**
 * Rule-based insights: fixed thresholds over measured totals, no AI, and
 * labelled as such. Each says what changed with its numbers, why it matters
 * and what to do. The wording never claims a cause, because no rule here can
 * establish one.
 */
export default async function AutomatedInsightsPanel({ insights, emptyHint }: { insights: Insight[]; emptyHint: string }) {
  const t = await getTranslations("adminDashboard.insights");

  return (
    <DashPanel id="insights" title={t("title")}>
      {insights.length === 0 ? (
        <p className="dash-none">
          {t("emptyTitle")}. {emptyHint}
        </p>
      ) : (
        <ul className="dash-list">
          {insights.map((insight) => {
            const priority = PRIORITY[insight.severity];
            return (
              <li key={insight.key} className="py-3 first:pt-1">
                <p className={`dash-state ${priority.status}`}>{t(`priority.${priority.key}`)}</p>
                <p className="dash-item-title">{t(insight.key, insight.params)}</p>
                <p className="dash-small">{t(`why.${insight.key}`)}</p>
                <p className="dash-small">
                  {t(`action.${insight.key}`)}{" "}
                  <Link href={insight.href} className="dash-link">
                    {t("viewData")}
                  </Link>
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <p className="dash-small mt-2">{t("disclaimer")}</p>
    </DashPanel>
  );
}
