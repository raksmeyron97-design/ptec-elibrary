import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AlertOctagon, AlertTriangle, CircleCheck, CircleHelp, type LucideIcon } from "lucide-react";
import type { HealthCheckKey, HealthLevel } from "@/lib/admin/dashboard-shared";

/** Never colour alone: each level has its own icon shape and its own word. */
const LEVEL_ICON: Record<HealthLevel, LucideIcon> = {
  operational: CircleCheck,
  degraded: AlertTriangle,
  critical: AlertOctagon,
  unknown: CircleHelp,
};

/**
 * "Is the library running normally?", in the band beside the date. When a
 * check is failing it is named, and the line leads to the System tab.
 */
export default async function HeaderStatus({
  level,
  failing,
  href,
}: {
  level: HealthLevel;
  /** The checks that are not passing. */
  failing: HealthCheckKey[];
  href: string;
}) {
  const [t, tCheck] = await Promise.all([
    getTranslations("adminDashboard.status"),
    getTranslations("adminDashboard.health.check"),
  ]);
  const Icon = LEVEL_ICON[level];
  const label = t(`level.${level}`);

  if (failing.length === 0) {
    return (
      <span className="dash-fact" data-level={level}>
        <Icon aria-hidden="true" />
        {label}
      </span>
    );
  }
  return (
    <Link href={href} className="dash-fact" data-level={level}>
      <Icon aria-hidden="true" />
      {label}: {failing.map((key) => tCheck(key)).join(", ")}
    </Link>
  );
}
