import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { TrendingUp, AlertTriangle, Info } from "lucide-react";
import type { Insight, InsightSeverity } from "@/lib/admin/insights";

// Status tokens, not palette weights — same reasoning as KpiCard's TREND_STYLE:
// the severity language has to be the one used everywhere else in the app.
// The severity is a coloured WORD with its own icon shape — no tinted card
// and no coloured rail, so three insights read as one list.
const PRIORITY: Record<InsightSeverity, { key: string; icon: typeof Info; tone: string }> = {
  positive: { key: "opportunity", icon: TrendingUp, tone: "text-[var(--ptec-success-text)]" },
  warning: { key: "warning", icon: AlertTriangle, tone: "text-[var(--ptec-warning-text)]" },
  info: { key: "information", icon: Info, tone: "text-[var(--ptec-info-text)]" },
};

/**
 * Rule-based insights — deterministic thresholds over verified aggregates, no
 * LLM involvement, and labelled as such so nobody mistakes them for AI output.
 *
 * Each card answers three questions in order: what changed (with its numbers),
 * why it matters, and what to do next. Wording is correlational by
 * construction ("occurred after", "coincided with") because none of these
 * rules can establish causation.
 */
export default async function AutomatedInsightsPanel({
  insights,
  emptyHint,
}: {
  insights: Insight[];
  emptyHint: string;
}) {
  const t = await getTranslations("adminDashboard.insights");

  return (
    <section aria-labelledby="insights-heading" className="dash-card flex h-full min-w-0 flex-col">
      <header className="dash-panel-head">
        <div className="min-w-0 flex-1">
          <h2 id="insights-heading" className="text-sm font-bold leading-5 text-text-heading">
            {t("title")}
          </h2>
          <p className="mt-0.5 text-xs leading-[18px] text-text-muted">{t("eyebrow")}</p>
        </div>
      </header>

      <div className="dash-panel-body flex flex-1 flex-col">
        {insights.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1 px-3 py-8 text-center">
            <p className="text-xs font-semibold text-text-heading">{t("emptyTitle")}</p>
            <p className="max-w-xs text-xs text-text-muted">{emptyHint}</p>
          </div>
        ) : (
          <ul className="-mt-1 flex-1 divide-y divide-[var(--dash-line-subtle)]">
            {insights.map((insight) => {
              const p = PRIORITY[insight.severity];
              const Icon = p.icon;
              return (
                <li key={insight.key} className="py-3 first:pt-1">
                  <p className={`flex items-center gap-1.5 text-xs font-semibold ${p.tone}`}>
                    <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                    {t(`priority.${p.key}`)}
                  </p>
                  {/* What changed — with the numbers that triggered the rule. */}
                  <p className="mt-1 text-[13px] font-semibold leading-5 text-text-heading">
                    {t(insight.key, insight.params)}
                  </p>
                  {/* Why it matters. */}
                  <p className="mt-0.5 text-xs leading-[18px] text-text-muted">{t(`why.${insight.key}`)}</p>
                  {/* Recommended action + route to the underlying data. */}
                  <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p className="text-xs text-text-body">{t(`action.${insight.key}`)}</p>
                    <Link
                      href={insight.href}
                      className="whitespace-nowrap text-xs font-semibold text-brand hover:underline"
                    >
                      {/* The message already ends in "→". */}
                      {t("viewData")}
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <p className="mt-3 border-t border-[var(--dash-line-subtle)] pt-3 text-xs leading-[18px] text-text-muted">
          {t("disclaimer")}
        </p>
      </div>
    </section>
  );
}
