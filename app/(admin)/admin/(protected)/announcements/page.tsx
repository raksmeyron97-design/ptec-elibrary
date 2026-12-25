import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { LayoutTemplate, Plus } from "lucide-react";

import AnnouncementFilters from "@/components/admin/announcements/AnnouncementFilters";
import AnnouncementsDashboardClient from "@/components/admin/announcements/AnnouncementsDashboardClient";
import { AnnouncementEmptyState } from "@/components/admin/announcements/AnnouncementEmptyState";
import { ErrorRetry } from "@/components/admin/content/ErrorRetry";
import Figures from "@/components/admin/content/Figures";
import { dayTime } from "@/components/admin/content/dates";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { PageHeader, PageTabs } from "@/components/admin/kit";
import Pagination from "@/components/ui/core/Pagination";
import { withUpdatedParams } from "@/lib/admin/announcements-url";
import { getAnnouncementMetrics, getAnnouncementTabCounts, listAnnouncementCreators, queryAnnouncements } from "@/lib/admin/announcements/query";
import { DEFAULT_FILTERS, STATUS_TABS, tabFor, type AnnouncementFiltersValue, type AnnouncementSort, type StatusTab } from "@/lib/admin/announcements/shared";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export const metadata = { title: "Announcements — PTEC Admin" };

const PAGE_SIZE = 20;
const PERIODS = { "7d": 7, "30d": 30, "90d": 90 } as const;
type Period = keyof typeof PERIODS;

type SP = {
  q?: string;
  status?: string;
  channel?: string;
  priority?: string;
  audience?: string;
  creatorId?: string;
  langComplete?: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: string;
  page?: string;
  period?: string;
};

export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<SP> }) {
  /* READ. Composing, scheduling and pushing are separate write capabilities,
     each with its own resource row — `announcements` and `announcements_push`. */
  const { can } = await requireRouteAccess("announcements.manage");
  const canWrite = can("announcements.edit");
  const canPush = can("announcements.push");

  const [t, locale, sp] = await Promise.all([getTranslations("adminAnnouncements"), getLocale(), searchParams]);
  const nf = numberFormat(locale);

  const filters: AnnouncementFiltersValue = {
    q: sp.q ?? "",
    status: sp.status ?? DEFAULT_FILTERS.status,
    channel: sp.channel ?? DEFAULT_FILTERS.channel,
    priority: sp.priority ?? DEFAULT_FILTERS.priority,
    audience: sp.audience ?? DEFAULT_FILTERS.audience,
    creatorId: sp.creatorId ?? "",
    langComplete: sp.langComplete ?? DEFAULT_FILTERS.langComplete,
    dateFrom: sp.dateFrom ?? "",
    dateTo: sp.dateTo ?? "",
    sort: (sp.sort as AnnouncementSort) ?? DEFAULT_FILTERS.sort,
  };
  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const period: Period = sp.period === "7d" || sp.period === "90d" ? sp.period : "30d";

  const rangeEnd = new Date();
  const rangeStart = new Date(rangeEnd.getTime() - PERIODS[period] * 86_400_000);

  let listResult: Awaited<ReturnType<typeof queryAnnouncements>> | null = null;
  let metrics: Awaited<ReturnType<typeof getAnnouncementMetrics>> | null = null;
  let counts: Awaited<ReturnType<typeof getAnnouncementTabCounts>> | null = null;
  let creators: { id: string; name: string }[] = [];
  let loadError = false;

  try {
    [listResult, metrics, counts, creators] = await Promise.all([
      queryAnnouncements(filters, page - 1, PAGE_SIZE),
      getAnnouncementMetrics(rangeStart.toISOString(), rangeEnd.toISOString()),
      getAnnouncementTabCounts(),
      listAnnouncementCreators(),
    ]);
  } catch {
    loadError = true;
  }

  const hasActiveFilters = Boolean(
    filters.q || filters.status !== "all" || filters.channel !== "all" || filters.priority !== "all" ||
    filters.audience !== "all" || filters.creatorId || filters.langComplete !== "all" || filters.dateFrom || filters.dateTo,
  );
  const params = new URLSearchParams(Object.entries(sp).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const tab = (key: StatusTab | "all") => ({
    key,
    label: t(`tabs.${key}`),
    count: counts?.[key] ?? 0,
    href: withUpdatedParams(params, { status: key === "all" ? null : key }),
  });
  const rate = metrics?.deliverySuccessRate;

  return (
    <div className="adm-page">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <nav className="ct-range" aria-label={t("metrics.rangeLabel")}>
              {(Object.keys(PERIODS) as Period[]).map((p) => (
                <Link key={p} href={withUpdatedParams(params, { period: p })} scroll={false} aria-current={p === period ? "true" : undefined}>
                  {t(`metrics.period.${p}`)}
                </Link>
              ))}
            </nav>
            <Link href="/admin/announcements/templates" className="ct-band-link">
              <LayoutTemplate aria-hidden="true" /> {t("templatesAction")}
            </Link>
            {canWrite && (
              <Link href="/admin/announcements/new" className="ct-add">
                <Plus aria-hidden="true" /> {t("newAction")}
              </Link>
            )}
          </>
        }
      />

      {loadError || !metrics || !counts || !listResult ? (
        <ErrorRetry title={t("loadError")} action={t("retry")} />
      ) : (
        <>
          <Figures
            figures={[
              { key: "showing", label: t("metrics.active"), value: nf.format(metrics.active), note: metrics.needResend ? t("metrics.needResend", { count: metrics.needResend }) : t("metrics.activeNote") },
              { key: "scheduled", label: t("metrics.scheduled"), value: nf.format(metrics.scheduled), note: metrics.nextScheduledAt ? t("metrics.next", { date: dayTime(metrics.nextScheduledAt, locale) }) : t("metrics.noneScheduled") },
              { key: "drafts", label: t("metrics.drafts"), value: nf.format(counts.draft), note: t("metrics.toApprove", { count: counts.awaiting_approval }) },
              { key: "subscribers", label: t("metrics.subscribers"), value: nf.format(metrics.pushSubscribers), note: t("metrics.subscribersNote") },
              {
                key: "rate",
                label: t("metrics.deliveryRate"),
                value: rate == null ? "–" : `${nf.format(Math.round(rate * 100))}%`,
                note: rate == null ? t("metrics.noDeliveryData") : t("metrics.deliveryAttempts", { count: metrics.deliveryAttempts }),
              },
            ]}
          />
          <PageTabs label={t("filters.byStatus")} active={tabFor(filters.status)} tabs={[tab("all"), ...(Object.keys(STATUS_TABS) as StatusTab[]).map(tab)]} />

          {!canWrite && <p className="af-note mt-4">{t("readOnlyNotice")}</p>}
          {canWrite && !canPush && <p className="af-note mt-4">{t("noPushPermissionNotice")}</p>}

          {counts.all === 0 ? (
            <AnnouncementEmptyState />
          ) : (
            <>
              <AnnouncementFilters value={filters} creators={creators} />
              <AnnouncementsDashboardClient
                rows={listResult.rows}
                showing={
                  <div className="ct-count">
                    <span role="status">{t("filters.resultCount", { count: listResult.total })}</span>
                    {hasActiveFilters && (
                      <Link href="/admin/announcements" scroll={false} className="adm-link">
                        {t("filters.clearFilters")}
                      </Link>
                    )}
                  </div>
                }
              />
              <div className="ct-pages">
                <Pagination
                  currentPage={page}
                  totalPages={listResult.totalPages}
                  totalItems={listResult.total}
                  pageSize={PAGE_SIZE}
                  searchParams={sp as Record<string, string | undefined>}
                  basePath="/admin/announcements"
                />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
