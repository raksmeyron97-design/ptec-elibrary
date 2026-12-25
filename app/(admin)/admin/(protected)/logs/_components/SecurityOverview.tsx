"use client";

// Every number is a part of the SAME set the Security tab is drawn from:
// denied + failed + other always sums to the tab's count. Each row filters the
// list below to exactly the events it counted.

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { SectionHead } from "@/components/admin/insights/parts";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import type { ActivitySecurityBreakdown } from "@/lib/admin/activity-log";

export type SecurityDrill = { tab: "security"; status?: "denied" | "failed" | null };

export default function SecurityOverview({
  security, onDrill,
}: {
  security: ActivitySecurityBreakdown;
  onDrill: (drill: SecurityDrill) => void;
}) {
  const t = useTranslations("adminLogs.security");
  const tReason = useTranslations("adminLogs.reason");
  const nf = numberFormat(useLocale());
  const clear = security.total === 0;
  const rows = [
    { key: "denied", count: security.deniedDownloads, status: "denied" },
    { key: "failed", count: security.failedDownloads, status: "failed" },
    { key: "other", count: security.otherSecurity, status: null },
  ] as const;

  return (
    <div className="ains-half">
      <section aria-labelledby="logs-security">
        <SectionHead id="logs-security" title={t("title")} note={clear ? t("allClear") : t("totalAlerts", { count: security.total })} />
        {clear ? (
          <p className="ains-none">{t("emptyBody")}</p>
        ) : (
          <ul className="ains-list">
            {rows.map((row) => (
              <li key={row.key}>
                <button
                  type="button"
                  className="slog-drill"
                  onClick={() => onDrill({ tab: "security", status: row.status })}
                  disabled={row.count === 0}
                  aria-label={t("drillLabel", { label: t(row.key), count: row.count })}
                >
                  <b>{t(row.key)}</b>
                  <b className="ains-num">{nf.format(row.count)}</b>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="ains-side">
        {!clear && (security.reasons.length > 0 || security.unspecified > 0) && (
          <section aria-labelledby="logs-reasons">
            <SectionHead id="logs-reasons" title={t("reasons")} />
            <ul className="ains-rank">
              {security.reasons.map((row) => (
                <li key={row.reason}>
                  <span className="ains-rank-name">{tReason.has(row.reason) ? tReason(row.reason) : row.reason}</span>
                  <b>{nf.format(row.count)}</b>
                </li>
              ))}
              {security.unspecified > 0 && (
                <li>
                  <span className="ains-rank-name">{t("unspecified")}</span>
                  <b>{nf.format(security.unspecified)}</b>
                </li>
              )}
            </ul>
          </section>
        )}
        <section aria-labelledby="logs-closer">
          <SectionHead id="logs-closer" title={t("closer")} note={t("closerNote")} />
          <Link href="/admin/security" className="adm-link">{t("console")}</Link>
        </section>
      </div>
    </div>
  );
}
