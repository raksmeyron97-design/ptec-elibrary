import { getFormatter, getTranslations } from "next-intl/server";
import { MessageSquareWarning } from "lucide-react";
import { Badge, EmptyState, PageHeader, PageTabs } from "@/components/admin/kit";
import Pagination from "@/components/ui/core/Pagination";
import { getAssistantReports, REPORTS_PER_PAGE, type ReportStatus } from "@/lib/admin/assistant-reports";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import ReviewButton from "./_components/ReviewButton";

export const dynamic = "force-dynamic";

const BASE_PATH = "/admin/assistant-reports";

export default async function AssistantReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const { supabase, can } = await requireRouteAccess("insights.assistantReports");
  const params = await searchParams;
  const status: ReportStatus = params.status === "resolved" ? "resolved" : "open";
  const page = Math.max(1, Math.trunc(Number(params.page)) || 1);

  const [t, format, { reports, counts }] = await Promise.all([
    getTranslations("adminAssistantReports"),
    getFormatter(),
    getAssistantReports(supabase, status, page),
  ]);
  const canReview = can("insights.assistantResolve");
  const totalPages = Math.max(1, Math.ceil(counts[status] / REPORTS_PER_PAGE));

  return (
    <div>
      <PageHeader title={t("title")} description={t("description")} />
      <PageTabs
        label={t("tabsLabel")}
        active={status}
        tabs={[
          { key: "open", label: t("open"), count: counts.open, href: BASE_PATH },
          { key: "resolved", label: t("reviewed"), count: counts.resolved, href: `${BASE_PATH}?status=resolved` },
        ]}
      />

      {reports.length === 0 ? (
        <EmptyState
          icon={<MessageSquareWarning />}
          title={t(status === "open" ? "emptyOpen" : "emptyReviewed")}
          description={status === "open" ? t("emptyOpenBody") : undefined}
        />
      ) : (
        <ul className="divide-y divide-divider">
          {reports.map((report) => (
            <li key={report.id} className="grid gap-x-10 gap-y-4 py-6 lg:grid-cols-[minmax(0,1fr)_13rem]">
              <article aria-labelledby={`report-${report.id}`} className="min-w-0 max-w-[80ch]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-text-muted">
                  <Badge tone="warning">{t(`reason.${report.reason}`)}</Badge>
                  <time dateTime={report.createdAt}>
                    {format.dateTime(new Date(report.createdAt), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Phnom_Penh" })}
                  </time>
                </div>
                <h2 id={`report-${report.id}`} className="mt-2 text-lg font-bold leading-relaxed text-text-heading [overflow-wrap:anywhere]">
                  {report.question}
                </h2>
                <p lang={report.locale} className="mt-2 whitespace-pre-line text-base leading-relaxed text-text-body [overflow-wrap:anywhere]">
                  {report.answer}
                </p>
                {(report.record || report.sources.length > 0) && (
                  <dl className="mt-3 space-y-1 text-[15px]">
                    {report.record && (
                      <div className="flex flex-wrap gap-x-2">
                        <dt className="text-text-muted">{t("askedAbout")}</dt>
                        <dd>
                          <a href={report.record.url} target="_blank" rel="noopener" className="text-brand underline underline-offset-2">
                            {report.record.title}
                          </a>
                        </dd>
                      </div>
                    )}
                    {report.sources.length > 0 && (
                      <div className="flex flex-wrap gap-x-2">
                        <dt className="text-text-muted">{t("cited")}</dt>
                        <dd>
                          <ul className="flex flex-wrap gap-x-4 gap-y-1">
                            {report.sources.map((source) => (
                              <li key={`${source.url}-${source.page}`}>
                                <a href={source.url} target="_blank" rel="noopener" className="text-brand underline underline-offset-2">
                                  {source.page ? t("sourcePage", { title: source.title, page: source.page }) : source.title}
                                </a>
                              </li>
                            ))}
                          </ul>
                        </dd>
                      </div>
                    )}
                  </dl>
                )}
              </article>
              {canReview && (
                <div className="lg:text-end">
                  <ReviewButton id={report.id} reviewed={status === "resolved"} question={report.question} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={counts[status]}
          pageSize={REPORTS_PER_PAGE}
          searchParams={params}
          basePath={BASE_PATH}
        />
      )}
    </div>
  );
}
