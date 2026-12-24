"use client";

import { AlertOctagon, AlertTriangle, CheckCircle2, HelpCircle, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { HealthLevel, HealthPulse } from "@/lib/admin/dashboard-shared";
import { useMetricSelection } from "./MetricSelection";

/** Each level has its own icon shape: colour is never the only cue. */
const LEVEL_STYLE: Record<HealthLevel, { status: string; icon: LucideIcon }> = {
  operational: { status: "dash-status--ok", icon: CheckCircle2 },
  degraded: { status: "dash-status--warn", icon: AlertTriangle },
  critical: { status: "dash-status--crit", icon: AlertOctagon },
  unknown: { status: "dash-status--neutral", icon: HelpCircle },
};

/**
 * The verdict on the library's systems, at the head of "Needs attention": the
 * level, the checks that fail by name, and a way to every measured value.
 */
export default function HealthCard({ pulse }: { pulse: HealthPulse }) {
  const t = useTranslations("adminDashboard.health");
  const { openDetails } = useMetricSelection();
  const { status, icon: Icon } = LEVEL_STYLE[pulse.level];
  const failing = pulse.checks.filter((c) => c.level === "warn" || c.level === "critical");

  /* A check that has not reported is not a check that failed. "1 of 4 checks
     passing" on a new deployment, where three are still unknown, reads as an
     alarm beside a green verdict, so the unknown ones are counted apart. */
  const summary =
    failing.length > 0
      ? t("failingList", { list: failing.map((c) => t(`check.${c.key}`)).join(", ") })
      : pulse.unknown > 0
        ? t("passingWithUnknown", { passing: pulse.passing, total: pulse.checks.length, unknown: pulse.unknown })
        : t("allPassing", { total: pulse.checks.length });

  return (
    <div className={`dash-health ${status}`}>
      <Icon aria-hidden="true" />
      <div>
        <p>
          <b>{t("title")}:</b> <b>{t(`level.${pulse.level}`)}</b>
        </p>
        <p>{summary}</p>
        <button type="button" onClick={() => openDetails("health")} className="dash-link">
          {t("viewChecks")}
        </button>
      </div>
    </div>
  );
}
