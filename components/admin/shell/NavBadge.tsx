import { useTranslations } from "next-intl";
import type { BadgeInfo, NavChild } from "./types";

/** Sum of a group's child badges, so a closed group still signals that
 *  something inside it needs attention. */
export function groupBadgeOf(children: NavChild[]): BadgeInfo | undefined {
  const badges = children.map((c) => c.badge).filter((b): b is BadgeInfo => !!b);
  if (badges.length === 0) return undefined;
  return {
    count: badges.reduce((sum, b) => sum + b.count, 0),
    severity: badges.some((b) => b.severity === "critical") ? "critical" : "attention",
  };
}

/** Visible count. Gold = work waiting, red = something broken; the number
 *  itself carries the meaning, so status is never conveyed by colour alone. */
export function CountPill({ badge }: { badge: BadgeInfo }) {
  return (
    <span className="adm-count" data-severity={badge.severity}>
      <span aria-hidden="true">{badge.count > 99 ? "99+" : badge.count}</span>
      <BadgeWords badge={badge} />
    </span>
  );
}

/** A dot for a closed group or a folded sidebar; the count is read out. */
export function CountDot({ badge }: { badge: BadgeInfo }) {
  return (
    <span className="adm-dot" data-severity={badge.severity}>
      <BadgeWords badge={badge} />
    </span>
  );
}

function BadgeWords({ badge }: { badge: BadgeInfo }) {
  const t = useTranslations("adminShell.nav");
  return (
    <span className="sr-only">
      {t(badge.severity === "critical" ? "badgeCritical" : "badgeAttention", { count: badge.count })}
    </span>
  );
}
