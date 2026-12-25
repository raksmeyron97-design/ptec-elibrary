import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ChevronRight, Copyright, Pencil, Tags, TextQuote } from "lucide-react";
import {
  getBrokenFiles,
  getCanonicalBackfillReconciliation,
  getContributorTrustReport,
  getFileHealthSummary,
  getMetadataQualityReport,
  getResourceStatsReconciliation,
  getSeoHealth,
} from "@/app/actions/data-quality";
import { filterGaps, TIER_ORDER, type QualityRecordType } from "@/lib/admin/metadata-quality-report";
import type { MetadataQualityTier } from "@/lib/admin/thesis-metadata-quality";
import ResourceCountAudit from "@/components/admin/ResourceCountAudit";
import CanonicalBackfillAudit from "@/components/admin/CanonicalBackfillAudit";
import SeoHealthAudit from "@/components/admin/SeoHealthAudit";
import ContributorTrustAudit from "@/components/admin/ContributorTrustAudit";
import CatalogueTextAudit from "@/components/admin/CatalogueTextAudit";
import DashCover from "@/components/admin/dashboard/DashCover";
import { dateTimeFormat, numberFormat } from "@/components/admin/dashboard/formatters";
import BrokenFiles from "@/components/admin/data-quality/BrokenFiles";
import { checksToLookAt } from "@/components/admin/data-quality/checks";
import MetadataAnalysis from "@/components/admin/data-quality/MetadataAnalysis";
import RepairQueue from "@/components/admin/data-quality/RepairQueue";
import { BarList, Figures, SectionHead } from "@/components/admin/insights/parts";
import { PageHeader, PageTabs } from "@/components/admin/kit";
import { canRoute, requireRouteAccess } from "@/lib/admin/route-guard";
import "@/app/admin-insights.css";

export const dynamic = "force-dynamic";

const BASE_PATH = "/admin/data-quality";
const DEFAULT_PAGE_SIZE = 15;
const PAGE_SIZES = [15, 30, 60];
const VIEWS = ["overview", "queue", "files", "checks"] as const;
type View = (typeof VIEWS)[number];

type T = (key: string, values?: Record<string, string | number>) => string;
type SP = Partial<Record<"view" | "page" | "size" | "type" | "tier" | "field" | "q", string>>;

/** `view` names the tab; an address saved before the page had tabs carries
 *  only the queue's filters, and still opens the queue. */
function viewOf(sp: SP): View {
  if (sp.view) return (VIEWS as readonly string[]).includes(sp.view) ? (sp.view as View) : "overview";
  return sp.type || sp.tier || sp.field || sp.q || sp.page || sp.size ? "queue" : "overview";
}

const queueHref = (filter: Record<string, string> = {}) =>
  `${BASE_PATH}?${new URLSearchParams({ view: "queue", ...filter }).toString()}`;

function timeAgo(iso: string | null, t: T, locale: string): string {
  if (!iso) return t("time.never");
  const timestamp = new Date(iso).getTime();
  if (!Number.isFinite(timestamp)) return t("time.unknown");
  const days = Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000));
  if (days === 0) return t("time.today");
  if (days === 1) return t("time.yesterday");
  if (days < 30) return t("time.daysAgo", { count: days });
  return dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}

export default async function DataQualityPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireRouteAccess("insights.dataQuality");
  // The rights review opens at books: write, so it is linked only for those it admits.
  const canRights = await canRoute("books.rights");

  const [sp, locale, t, metadata, fileHealth, brokenFiles, resourceStats, backfill, seoHealth, contributors] =
    await Promise.all([
      searchParams,
      getLocale(),
      getTranslations("adminDataQuality"),
      getMetadataQualityReport(),
      getFileHealthSummary(),
      getBrokenFiles(),
      getResourceStatsReconciliation(),
      getCanonicalBackfillReconciliation(),
      getSeoHealth(),
      getContributorTrustReport(),
    ]);

  const nf = numberFormat(locale);
  const view = viewOf(sp);
  const { report } = metadata;
  const urgent = report.gaps.filter((gap) => gap.completeness < 50).length;
  const lastSweep = timeAgo(fileHealth.checkedAt, t, locale);

  const tabs: { key: View; count?: number }[] = [
    { key: "overview" },
    { key: "queue", count: report.gaps.length },
    { key: "files", count: brokenFiles.length },
    {
      key: "checks",
      count: checksToLookAt({ stats: resourceStats.reconciliation, backfill, seo: seoHealth, contributors, text: metadata.text }),
    },
  ];

  return (
    <div className="adm-page ains">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          report.gaps.length > 0 ? (
            <Link
              href={report.gaps[0].editUrl}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 font-bold"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              {t("fixNext")}
            </Link>
          ) : undefined
        }
      />
      <Figures
        label={t("metrics.aria")}
        items={[
          {
            key: "average",
            number: `${nf.format(report.averageCompleteness)}%`,
            label: t("figures.average"),
            note: t("figures.averageNote", { count: nf.format(report.completeCount) }),
          },
          {
            key: "gaps",
            number: nf.format(report.gaps.length),
            label: t("figures.gaps"),
            note: t("figures.gapsNote", { count: nf.format(report.scoredCount) }),
          },
          { key: "urgent", number: nf.format(urgent), label: t("figures.half"), note: urgent > 0 ? t("figures.halfNote") : t("figures.halfNone") },
          {
            key: "files",
            number: nf.format(brokenFiles.length),
            label: t("figures.files"),
            note: brokenFiles.length > 0 ? t("figures.filesNote") : t("metrics.lastSweep", { time: lastSweep }),
          },
        ]}
      />
      <PageTabs
        label={t("tabs.label")}
        active={view}
        format={(n) => nf.format(n)}
        tabs={tabs.map(({ key, count }) => ({
          key,
          count,
          label: t(`tabs.${key}`),
          href: key === "overview" ? BASE_PATH : `${BASE_PATH}?view=${key}`,
        }))}
      />

      {!metadata.available && (
        <div role="alert" className="ains-note ains-note--bad">
          <b>{t("alert.title")}</b>
          <p>{t("alert.body")}</p>
        </div>
      )}

      {view === "overview" && (
        <>
          <MetadataAnalysis report={report} queueHref={queueHref} />
          <div className="ains-half">
            <section aria-labelledby="quality-first">
              <SectionHead id="quality-first" title={t("first.title")} note={t("first.note")}>
                <Link href={queueHref()} className="adm-link" scroll={false}>
                  {t("viewAll")}
                </Link>
              </SectionHead>
              {report.gaps.length === 0 ? (
                <p className="ains-none">{t("gaps.completeTitle")}</p>
              ) : (
                <ul className="ains-list">
                  {report.gaps.slice(0, 5).map((gap) => (
                    <li key={`${gap.type}-${gap.id}`}>
                      <DashCover coverUrl={gap.coverUrl ?? null} seed={gap.id} />
                      <div className="min-w-0">
                        <p className="adm-title" dir="auto">
                          {gap.title}
                        </p>
                        <p className="adm-meta">
                          <b>{nf.format(gap.completeness)}%</b>,{" "}
                          {t("gaps.missingField", {
                            field: gap.missing.map((f) => (t.has(`fields.${f.key}`) ? t(`fields.${f.key}`) : f.label)).join(", "),
                          })}
                        </p>
                      </div>
                      <Link href={gap.editUrl} className="adm-act" title={t("gaps.edit")} aria-label={t("gaps.editAria", { title: gap.title })}>
                        <Pencil aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="ains-side">
              <section aria-labelledby="quality-sweep">
                <SectionHead
                  id="quality-sweep"
                  title={t("sweep.eyebrow")}
                  note={
                    fileHealth.available
                      ? t("sweep.checked", { count: nf.format(fileHealth.checkedFileCount), time: lastSweep })
                      : t("sweep.unavailable")
                  }
                >
                  <Link href={`${BASE_PATH}?view=files`} className="adm-link" scroll={false}>
                    {t("sweep.view")}
                  </Link>
                </SectionHead>
                {fileHealth.available && fileHealth.checkedFileCount > 0 ? (
                  <BarList
                    items={(
                      [
                        ["healthy", fileHealth.healthyFileCount, "var(--ptec-success)"],
                        ["unknown", fileHealth.unknownFileCount, "var(--ptec-amber)"],
                        ["broken", fileHealth.brokenFileCount, "var(--ptec-danger)"],
                      ] as const
                    ).map(([key, count, color]) => ({
                      key,
                      name: t(`sweep.${key}`),
                      value: nf.format(count),
                      percent: (count / fileHealth.checkedFileCount) * 100,
                      color,
                    }))}
                  />
                ) : (
                  <p className="ains-sub">{fileHealth.available ? t("sweep.noBaseline") : t("sweep.applyMigration")}</p>
                )}
              </section>
              <section aria-labelledby="quality-reviews">
                <SectionHead id="quality-reviews" title={t("reviews.title")} />
                <div className="mt-1">
                  {(
                    [
                      ["descriptions", TextQuote],
                      ["classification", Tags],
                      ...(canRights ? ([["rights", Copyright]] as const) : []),
                    ] as const
                  ).map(([key, Icon]) => (
                    <Link key={key} href={`${BASE_PATH}/${key}`} className="ains-goto">
                      <Icon aria-hidden="true" />
                      <span>
                        <b>{t(`${key}.title`)}</b>
                        <small>{t(`reviews.${key}`)}</small>
                      </span>
                      <ChevronRight aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      {view === "queue" && <Queue sp={sp} report={report} />}
      {view === "files" && <BrokenFiles files={brokenFiles} health={fileHealth} lastSweep={lastSweep} />}
      {view === "checks" && (
        <div>
          <SeoHealthAudit data={seoHealth} />
          <ContributorTrustAudit data={contributors} />
          <CatalogueTextAudit data={metadata.text} />
          {/* Keyed on the reconciliation timestamp: the panel seeds client state
              from this prop, so a fresh server fetch must remount it rather than
              leave the previous result on screen. */}
          <ResourceCountAudit key={resourceStats.reconciliation.checkedAt} initial={resourceStats} />
          <CanonicalBackfillAudit data={backfill} />
        </div>
      )}
    </div>
  );
}

/** Reads the queue's filters off the URL and shows one page of it. */
function Queue({ sp, report }: { sp: SP; report: Awaited<ReturnType<typeof getMetadataQualityReport>>["report"] }) {
  const type: QualityRecordType | "all" = sp.type === "book" || sp.type === "research" ? sp.type : "all";
  const tier = TIER_ORDER.includes(sp.tier as MetadataQualityTier) ? (sp.tier as MetadataQualityTier) : "all";
  const field = report.fields.some((entry) => entry.key === sp.field) ? sp.field : undefined;
  const query = (typeof sp.q === "string" ? sp.q : "").slice(0, 120).trim();
  const pageSize = PAGE_SIZES.includes(Number(sp.size)) ? Number(sp.size) : DEFAULT_PAGE_SIZE;

  const filtered = filterGaps(report.gaps, { type, tier, field, query });
  // Clamp rather than 404: a filter change can shrink the set under the page
  // number already in the URL, and an empty page there looks like data loss.
  const page = Math.min(Math.max(1, Number(sp.page ?? "1") || 1), Math.max(1, Math.ceil(filtered.length / pageSize)));

  return (
    <RepairQueue
      gaps={filtered.slice((page - 1) * pageSize, page * pageSize)}
      totalGaps={filtered.length}
      page={page}
      pageSize={pageSize}
      filters={{ type, tier, field: field ?? "all", query }}
      fields={report.fields}
      basePath={BASE_PATH}
      searchParams={{ ...sp, view: "queue" }}
    />
  );
}
