import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { Pencil } from "lucide-react";
import Pagination from "@/components/ui/core/Pagination";
import DashCover from "@/components/admin/dashboard/DashCover";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { Nothing } from "@/components/admin/insights/parts";
import UrlFilters from "@/components/admin/insights/UrlFilters";
import { TIER_ORDER, type FieldImpact, type QualityRecordType, type ScoredRecord } from "@/lib/admin/metadata-quality-report";
import type { MetadataQualityTier } from "@/lib/admin/thesis-metadata-quality";
import { TIER_COLOR } from "./MetadataAnalysis";

/** The state of a record in one number, with the bar that repeats it. */
export function Score({ value, tier, label }: { value: number; tier: MetadataQualityTier; label?: string }) {
  return (
    <span className="ains-score">
      <b>{label ?? `${value}%`}</b>
      <span className="ains-bar" aria-hidden="true">
        <i style={{ width: `${value}%`, background: TIER_COLOR[tier] }} />
      </span>
    </span>
  );
}

/**
 * Every published record with a metadata gap, worst first. The filters live in
 * the URL, so a filtered queue is a link to send to a colleague, and the
 * analysis links straight into it.
 */
export default async function RepairQueue({
  gaps,
  totalGaps,
  page,
  pageSize,
  filters,
  fields,
  basePath,
  searchParams,
}: {
  /** Already filtered AND sliced to the current page. */
  gaps: ScoredRecord[];
  /** Size of the filtered set, before slicing. */
  totalGaps: number;
  page: number;
  pageSize: number;
  filters: { type: QualityRecordType | "all"; tier: MetadataQualityTier | "all"; field: string; query: string };
  fields: FieldImpact[];
  basePath: string;
  searchParams: Record<string, string | undefined>;
}) {
  const [t, locale] = await Promise.all([getTranslations("adminDataQuality"), getLocale()]);
  const nf = numberFormat(locale);
  const totalPages = Math.max(1, Math.ceil(totalGaps / pageSize));
  const filtered = filters.type !== "all" || filters.tier !== "all" || filters.field !== "all" || filters.query !== "";
  const fieldLabel = (field: { key: string; label: string }) =>
    t.has(`fields.${field.key}`) ? t(`fields.${field.key}`) : field.label;
  const typeLabel = (type: QualityRecordType) => t(type === "book" ? "gaps.typeBook" : "gaps.typeThesis");

  return (
    <section aria-label={t("gaps.title")}>
      <UrlFilters
        search={{ param: "q", value: filters.query, placeholder: t("gaps.search") }}
        pageParam="page"
        keep={{ view: "queue" }}
        texts={{ find: t("gaps.find"), none: t("gaps.none") }}
        picks={[
          {
            param: "type",
            label: t("gaps.filterType"),
            value: filters.type,
            fallback: "all",
            options: [
              { value: "all", label: t("gaps.typeAll") },
              { value: "book", label: typeLabel("book") },
              { value: "research", label: typeLabel("research") },
            ],
          },
          {
            param: "tier",
            label: t("analysis.tiersTitle"),
            value: filters.tier,
            fallback: "all",
            options: [
              { value: "all", label: t("gaps.tierAll") },
              ...TIER_ORDER.map((tier) => ({ value: tier, label: `${t(`tier.${tier}`)}, ${t(`tierRange.${tier}`)}` })),
            ],
          },
          {
            param: "field",
            label: t("gaps.fieldLabel"),
            value: filters.field,
            fallback: "all",
            options: [
              { value: "all", label: t("gaps.fieldAll") },
              ...fields.map((field) => ({ value: field.key, label: t("gaps.missingField", { field: fieldLabel(field) }) })),
            ],
          },
        ]}
      />
      <p className="ains-status">
        {t("gaps.countLabel", { count: nf.format(totalGaps) })}
        {filtered && (
          <Link href={`${basePath}?view=queue`} className="adm-link" scroll={false}>
            {t("analysis.clearFilters")}
          </Link>
        )}
      </p>

      {gaps.length === 0 ? (
        <Nothing title={filtered ? t("gaps.noMatchTitle") : t("gaps.completeTitle")}>
          {filtered ? t("gaps.noMatchBody") : t("gaps.completeBody")}
        </Nothing>
      ) : (
        <table className="adm-table ains-table">
          <caption className="sr-only">{t("gaps.title")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("gaps.colRecord")}</th>
              <th scope="col">{t("gaps.colType")}</th>
              <th scope="col">{t("gaps.colComplete")}</th>
              <th scope="col">{t("gaps.colMissing")}</th>
              <th scope="col">
                <span className="sr-only">{t("gaps.edit")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {gaps.map((gap) => (
              <tr key={`${gap.type}-${gap.id}`}>
                <td>
                  <div className="flex items-start gap-4">
                    <DashCover coverUrl={gap.coverUrl ?? null} seed={gap.id} />
                    <p className="adm-title" dir="auto">
                      {gap.title}
                    </p>
                  </div>
                </td>
                <td className="whitespace-nowrap" data-label={t("gaps.colType")}>{typeLabel(gap.type)}</td>
                <td>
                  <Score value={gap.completeness} tier={gap.tier} label={`${nf.format(gap.completeness)}%`} />
                </td>
                <td data-label={t("gaps.colMissing")}>{gap.missing.map(fieldLabel).join(", ")}</td>
                <td>
                  <Link
                    href={gap.editUrl}
                    className="adm-act"
                    title={t("gaps.edit")}
                    aria-label={t("gaps.editAria", { title: gap.title })}
                  >
                    <Pencil aria-hidden="true" />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {totalGaps > 15 && (
        <div className="ains-pager">
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={totalGaps}
            pageSize={pageSize}
            searchParams={searchParams}
            basePath={basePath}
            pageSizeOptions={[15, 30, 60]}
          />
        </div>
      )}
    </section>
  );
}
