"use client";

// Where activity is concentrated, busiest first. Each row filters the list
// below to its type; pressing it again takes the filter away.

import { useLocale, useTranslations } from "next-intl";
import { SectionHead } from "@/components/admin/insights/parts";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import type { ActivityResourceRow } from "@/lib/admin/activity-log";
import type { ResourceType } from "@/lib/admin/activity-log-shared";

export default function ResourceActivity({
  rows, chosen, onDrill,
}: {
  rows: ActivityResourceRow[];
  chosen: ResourceType | "all";
  onDrill: (resourceType: ResourceType) => void;
}) {
  const t = useTranslations("adminLogs");
  const nf = numberFormat(useLocale());
  return (
    <section aria-labelledby="logs-resources">
      <SectionHead id="logs-resources" title={t("resources.title")} note={t("resources.subtitle")} />
      {rows.length === 0 ? (
        <p className="ains-none">{t("resources.empty")}</p>
      ) : (
        <ul className="ains-list">
          {rows.map((row) => (
            <li key={row.resourceType}>
              <button
                type="button"
                className="slog-drill"
                aria-pressed={chosen === row.resourceType}
                onClick={() => onDrill(row.resourceType)}
                aria-label={t("resources.drillLabel", {
                  resource: t(`resource.${row.resourceType}`),
                  total: nf.format(row.total),
                  views: nf.format(row.views),
                  downloads: nf.format(row.downloads),
                })}
              >
                <span>
                  <b>{t(`resource.${row.resourceType}`)}</b>
                  <small>
                    {t("resources.split", {
                      views: nf.format(row.views),
                      downloads: nf.format(row.downloads),
                      security: nf.format(row.security),
                    })}
                  </small>
                </span>
                <b className="ains-num">{nf.format(row.total)}</b>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
