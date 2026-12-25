import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { CanDo } from "@/components/admin/access/AdminCapabilities";
import { ErrorRetry } from "@/components/admin/content/ErrorRetry";
import { PageHeader, PageTabs } from "@/components/admin/kit";
import Pagination from "@/components/ui/core/Pagination";
import ThesisStats from "@/components/admin/theses/ThesisStats";
import BackfillCoverage from "@/components/admin/theses/BackfillCoverage";
import ThesisFilters from "@/components/admin/theses/ThesisFilters";
import ThesesListClient from "@/components/admin/theses/ThesesListClient";
import {
  BACKFILL_OPTIONS,
  FILE_STATUS_OPTIONS,
  getBackfillCoverage,
  getTheses,
  getThesesSummary,
  getThesisFilterOptions,
  METADATA_QUALITY_OPTIONS,
  UNFINISHED,
} from "@/lib/admin/theses";
import { withUpdatedParams } from "@/lib/admin/theses-url";
import { requireRouteAccess } from "@/lib/admin/route-guard";

const PAGE_SIZE = 20;

type SP = {
  q?: string;
  status?: string;
  program?: string;
  cohort?: string;
  academicYear?: string;
  fileStatus?: string;
  metadataQuality?: string;
  backfill?: string;
  sort?: string;
  page?: string;
};

const oneOf = <T extends string>(options: readonly T[], value: string | undefined) => options.find((option) => option === value);

export default async function AdminThesesPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  await requireRouteAccess("theses.manage");

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? "1") || 1);

  const [t, tQuality, thesesResult, summary, filterOptions, coverage] = await Promise.all([
    getTranslations("adminTheses"),
    getTranslations("adminEbooks.quality"),
    getTheses({
      q: sp.q,
      status: sp.status,
      program: sp.program,
      cohort: sp.cohort,
      academicYear: sp.academicYear,
      fileStatus: sp.fileStatus,
      metadataQuality: sp.metadataQuality,
      backfill: sp.backfill,
      sort: sp.sort,
      page,
      pageSize: PAGE_SIZE,
    }),
    getThesesSummary(),
    getThesisFilterOptions(),
    getBackfillCoverage(),
  ]);

  const totalPages = Math.max(1, Math.ceil(thesesResult.total / PAGE_SIZE));
  const hasActiveFilters = Boolean(
    sp.q || sp.status || sp.program || sp.cohort || sp.academicYear || sp.fileStatus || sp.metadataQuality || sp.backfill,
  );

  const params = new URLSearchParams(Object.entries(sp).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const tab = (key: string, label: string, count: number) => ({
    key,
    label,
    count,
    href: withUpdatedParams(params, { status: key === "all" ? null : key }),
  });
  const rejected = summary.total - summary.published - summary.pendingReview - summary.drafts - summary.scheduled - summary.archived;

  // The filters inside the popup, in words, since nothing else on the page names them.
  const fileStatus = oneOf(FILE_STATUS_OPTIONS, sp.fileStatus);
  const quality = oneOf(METADATA_QUALITY_OPTIONS, sp.metadataQuality);
  const backfill = oneOf(BACKFILL_OPTIONS, sp.backfill);
  const applied = [
    sp.academicYear,
    fileStatus && t(`fileStatus.${fileStatus}`),
    sp.metadataQuality === UNFINISHED ? t("filters.unfinished") : quality && t("filters.metadataChip", { label: tQuality(quality) }),
    backfill && t(`backfill.${backfill}`),
  ].filter(Boolean);

  return (
    <div className="adm-page">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          // The create route needs write; offering it to a read-only viewer
          // would only route them to a 403.
          <CanDo action="theses.create">
            <Link href="/admin/theses/create" className="ct-add">
              <Plus aria-hidden="true" />
              {t("toolbar.upload")}
            </Link>
          </CanDo>
        }
      />

      <ThesisStats summary={summary} />
      <BackfillCoverage coverage={coverage} />

      <PageTabs
        label={t("filters.byStatus")}
        active={sp.status || "all"}
        tabs={[
          tab("all", t("filters.all"), summary.total),
          tab("published", t("status.published"), summary.published),
          tab("pending_review", t("status.pending_review"), summary.pendingReview),
          tab("draft", t("status.draft"), summary.drafts),
          tab("scheduled", t("status.scheduled"), summary.scheduled),
          tab("archived", t("status.archived"), summary.archived),
          ...(rejected > 0 || sp.status === "rejected" ? [tab("rejected", t("status.rejected"), Math.max(0, rejected))] : []),
        ]}
      />

      <ThesisFilters
        value={{
          q: sp.q ?? "",
          program: sp.program ?? "",
          cohort: sp.cohort ?? "",
          academicYear: sp.academicYear ?? "",
          fileStatus: sp.fileStatus ?? "",
          metadataQuality: sp.metadataQuality ?? "",
          backfill: sp.backfill ?? "",
          sort: sp.sort ?? "newest",
        }}
        programs={filterOptions.programs}
        cohorts={filterOptions.cohorts}
        academicYears={filterOptions.academicYears}
      />

      {thesesResult.error ? (
        <ErrorRetry title={t("states.loadFailed")} action={t("states.retry")} />
      ) : (
        <ThesesListClient
          rows={thesesResult.rows}
          programs={filterOptions.programs}
          hasAnyThesesAtAll={summary.total > 0}
          showing={
            <div className="ct-count">
              <span role="status">{[t("toolbar.results", { count: thesesResult.total }), ...applied].join(" · ")}</span>
              {hasActiveFilters && (
                <Link href="/admin/theses" scroll={false} className="adm-link">
                  {t("filters.clearFilters")}
                </Link>
              )}
            </div>
          }
        />
      )}

      <div className="ct-pages">
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={thesesResult.total}
          pageSize={PAGE_SIZE}
          searchParams={sp as Record<string, string | undefined>}
          basePath="/admin/theses"
        />
      </div>
    </div>
  );
}
