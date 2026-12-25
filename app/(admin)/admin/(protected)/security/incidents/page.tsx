import Link from "next/link";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Nothing } from "@/components/admin/insights/parts";
import UrlFilters from "@/components/admin/insights/UrlFilters";
import Pagination from "@/components/ui/core/Pagination";
import { countLiveIncidents, listIncidents, type IncidentFilters } from "@/lib/admin/security-console";
import { INCIDENT_STATUSES, type IncidentStatus } from "@/lib/security/incident-policy";
import type { Severity } from "@/lib/security/model";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { flatten, LinkLimits, one, Risk, SecurityFrame, securityWords, SeverityWord, StatusWord, type SearchParams } from "../_components/security-ui";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminSecurityConsole.meta");
  return { title: `${t("incidents")} - PTEC Library`, robots: { index: false, follow: false } };
}

const BASE_PATH = "/admin/security/incidents";
const PAGE_SIZE = 25;

/**
 * The incident list. Every filter is in the URL, so a responder can paste a
 * filtered view into a chat and the person opening it sees the same rows.
 * Filtering and paging happen in Postgres, not in the browser.
 */
export default async function IncidentsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireRouteAccess("security.incidents");
  const [t, tFilters, locale, sp] = await Promise.all([
    getTranslations("adminSecurityConsole"),
    getTranslations("adminSecurity.filters"),
    getLocale(),
    searchParams,
  ]);

  const statusParam = one(sp, "status") ?? "live";
  const status = (
    statusParam === "all" || statusParam === "live" || INCIDENT_STATUSES.includes(statusParam as IncidentStatus) ? statusParam : "live"
  ) as NonNullable<IncidentFilters["status"]>;
  const severityParam = Number(one(sp, "severity"));
  const severity: IncidentFilters["severity"] = severityParam >= 1 && severityParam <= 4 ? (severityParam as Severity) : "all";

  const filters: IncidentFilters = {
    status,
    severity,
    category: one(sp, "category") ?? "all",
    search: (one(sp, "q") ?? "").slice(0, 80),
    from: one(sp, "from") ?? null,
    to: one(sp, "to") ?? null,
    page: Math.max(0, Number.parseInt(one(sp, "page") ?? "1", 10) - 1 || 0),
    pageSize: PAGE_SIZE,
  };
  const [result, open] = await Promise.all([listIncidents(filters), countLiveIncidents()]);
  const frame = { title: t("meta.incidents"), lead: t("incidents.lead"), tab: "incidents", open } as const;

  if (!result.available) {
    return (
      <SecurityFrame {...frame}>
        <Nothing title={t("incidents.missing")}>
          <p>{t("incidents.missingBody")}</p>
        </Nothing>
      </SecurityFrame>
    );
  }

  const { number, when, duration, named } = securityWords(t, locale);
  const filtered = Object.keys(flatten(sp)).some((key) => key !== "page" && one(sp, key));

  return (
    <SecurityFrame {...frame}>
      <UrlFilters
        pageParam="page"
        search={{ param: "q", value: filters.search ?? "", placeholder: `${tFilters("search")}: ${tFilters("searchHint")}` }}
        texts={{ find: tFilters("find"), none: tFilters("nothing") }}
        picks={[
          {
            param: "status",
            label: t("col.status"),
            value: status,
            fallback: "live",
            options: [
              { value: "live", label: t("filter.live") },
              { value: "all", label: t("filter.allStatuses") },
              ...INCIDENT_STATUSES.map((value) => ({ value, label: t(`status.${value}`) })),
            ],
          },
          {
            param: "severity",
            label: t("col.level"),
            value: String(severity),
            fallback: "all",
            options: [
              { value: "all", label: t("filter.allLevels") },
              ...([1, 2, 3, 4] as const).map((n) => ({ value: String(n), label: `${t(`severity.${n}`)} (${t("sev", { n })})` })),
            ],
          },
          {
            param: "category",
            label: t("col.category"),
            value: filters.category ?? "all",
            fallback: "all",
            options: [
              { value: "all", label: t("filter.allCategories") },
              ...result.categories.map((value) => ({ value, label: named("category", value) })),
            ],
          },
        ]}
      />
      <p className="ains-status">
        <span role="status">{t("incidents.count", { count: result.total })}</span>
        {filtered && (
          <Link href={BASE_PATH} className="adm-link">
            {tFilters("clear")}
          </Link>
        )}
      </p>
      <LinkLimits base={BASE_PATH} params={{ ...sp, incidentId: undefined, requestId: undefined }} />

      {result.incidents.length === 0 ? (
        <Nothing title={t("incidents.none")}>
          <p>{t("incidents.noneBody")}</p>
        </Nothing>
      ) : (
        <div className="ains-overflow">
          <table className="adm-table ains-table sec-table">
            <caption className="sr-only">{t("meta.incidents")}</caption>
            <thead>
              <tr>
                {(["incident", "level", "area", "status", "risk"] as const).map((key) => (
                  <th key={key} scope="col">
                    {t(`col.${key}`)}
                  </th>
                ))}
                <th scope="col" className="ains-num">
                  {t("col.events")}
                </th>
                <th scope="col">{t("col.detected")}</th>
                <th scope="col">{t("col.duration")}</th>
              </tr>
            </thead>
            <tbody>
              {result.incidents.map((incident) => (
                <tr key={incident.id}>
                  <td>
                    <Link href={`${BASE_PATH}/${incident.reference}`} className="adm-title sec-name">
                      {incident.title}
                    </Link>
                    <p className="adm-meta">{incident.reference}</p>
                  </td>
                  <td data-label={t("col.level")}>
                    <SeverityWord severity={incident.severity} />
                  </td>
                  <td data-label={t("col.area")}>
                    {named("area_name", incident.service)}
                    <p className="adm-meta sec-inline">{named("category", incident.category)}</p>
                  </td>
                  <td data-label={t("col.status")}>
                    <StatusWord status={incident.status} />
                  </td>
                  <td data-label={t("col.risk")}>
                    <Risk score={incident.riskScore} />
                  </td>
                  <td data-label={t("col.events")} className="ains-num">
                    {number(incident.eventCount)}
                  </td>
                  <td data-label={t("col.detected")}>{when(incident.firstSeen)}</td>
                  <td data-label={t("col.duration")}>
                    {incident.recoveredAt
                      ? duration(incident.durationMs)
                      : t("duration.ongoing", { duration: duration(incident.durationMs) })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="ains-pager">
        <Pagination
          currentPage={filters.page + 1}
          totalPages={result.totalPages}
          totalItems={result.total}
          pageSize={PAGE_SIZE}
          searchParams={flatten(sp)}
          basePath={BASE_PATH}
        />
      </div>
    </SecurityFrame>
  );
}
