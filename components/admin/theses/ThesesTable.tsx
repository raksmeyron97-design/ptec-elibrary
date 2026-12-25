"use client";

import Link from "next/link";
import { Eye, Pencil } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { day, dayTime } from "@/components/admin/content/dates";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import EbookCover from "@/components/admin/ebooks/EbookCover";
import { LongTitle } from "@/components/admin/kit";
import ThesisActionsMenu, { type ThesisRowActions } from "@/components/admin/theses/ThesisActionsMenu";
import ThesisDownloadControl from "@/components/admin/theses/ThesisDownloadControl";
import { useMissingFields } from "@/components/admin/theses/missing-fields";
import type { ThesisListRow, ThesisStatus } from "@/lib/admin/theses-shared";
import { thesisHref } from "@/lib/theses";

const STATUS_WORD: Record<ThesisStatus, string> = {
  published: "adm-word adm-word--ok",
  pending_review: "adm-word adm-word--wait",
  scheduled: "adm-word adm-word--go",
  draft: "adm-word",
  archived: "adm-word adm-word--plain",
  rejected: "adm-word adm-word--bad",
};
/** "Cohort 4". Older records hold the word too: "Cohort 2023". */
export const cohortLabel = (cohort: string | null, t: (key: "cohort", values: { cohort: string }) => string) =>
  cohort && /^\d+$/.test(cohort) ? t("cohort", { cohort }) : cohort;

/** Two are named; a third would make the row taller than its cover. */
const NAMED = 2;

/** The theses, each with its cover. On a narrow screen the row folds into a block. */
export default function ThesesTable({
  rows,
  programLabel,
  selectedIds,
  busyId,
  canEdit,
  onToggleSelect,
  onToggleSelectAll,
  actions,
}: {
  rows: ThesisListRow[];
  programLabel: (code: string | null) => string | null;
  selectedIds: Set<string>;
  busyId: string | null;
  canEdit: boolean;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  actions: ThesisRowActions;
}) {
  const t = useTranslations("adminTheses.table");
  const tStatus = useTranslations("adminTheses.status");
  const missing = useMissingFields();
  const locale = useLocale();
  const nf = numberFormat(locale);

  return (
    <div className="ct-list">
      <table className="adm-table ct-table">
        <caption className="sr-only">{t("caption")}</caption>
        <thead>
          <tr>
            {canEdit && (
              <th scope="col" className="ct-col-check">
                <label className="ct-check">
                  <input type="checkbox" checked={selectedIds.size === rows.length} onChange={onToggleSelectAll} />
                  <span className="sr-only">{t("selectAll")}</span>
                </label>
              </th>
            )}
            <th scope="col">{t("titleCol")}</th>
            <th scope="col" style={{ width: 176 }}>{t("statusCol")}</th>
            <th scope="col" style={{ width: 160 }}>{t("missingCol")}</th>
            <th scope="col" style={{ width: 128 }}>{t("statsCol")}</th>
            <th scope="col" style={{ width: 142 }}>{t("download")}</th>
            <th scope="col" style={{ width: canEdit ? 116 : 48 }}>
              <span className="sr-only">{t("actionsCol")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((thesis) => {
            const busy = busyId === thesis.id;
            const lacks = missing(thesis);
            const place = [
              programLabel(thesis.program),
              cohortLabel(thesis.cohort, t),
              thesis.academicYear,
            ].filter(Boolean);
            return (
              <tr key={thesis.id} data-selected={selectedIds.has(thesis.id) || undefined} aria-busy={busy || undefined}>
                {canEdit && (
                  <td className="ct-c-check">
                    <label className="ct-check">
                      <input type="checkbox" checked={selectedIds.has(thesis.id)} onChange={() => onToggleSelect(thesis.id)} />
                      <span className="sr-only">{t("selectOne", { title: thesis.title })}</span>
                    </label>
                  </td>
                )}
                <td className="ct-c-main">
                  <div className="ct-item">
                    <EbookCover coverUrl={thesis.coverUrl} title={thesis.title} className="ct-cover" />
                    <div>
                      <LongTitle title={thesis.title}>
                        <button type="button" className="adm-title" dir="auto" onClick={() => actions.onDetails(thesis)}>
                          <span className="adm-clamp">{thesis.title}</span>
                        </button>
                      </LongTitle>
                      <div className="ct-soft line-clamp-1" dir="auto" title={thesis.authorNames ?? undefined}>
                        {thesis.authorNames || t("noAuthor")}
                      </div>
                      {place.length > 0 && <div className="adm-meta line-clamp-1" title={place.join(" · ")}>{place.join(" · ")}</div>}
                    </div>
                  </div>
                </td>
                <td className="ct-c-line">
                  <span className={`ct-stack ${STATUS_WORD[thesis.status]}`}>{tStatus(thesis.status)}</span>
                  <span className="ct-stack adm-meta">
                    {thesis.status === "scheduled" ? dayTime(thesis.scheduledAt, locale) : t("updatedOn", { date: day(thesis.updatedAt ?? thesis.createdAt, locale) })}
                  </span>
                </td>
                <td className="ct-c-line">
                  {lacks.length === 0 ? (
                    <span className="ct-soft">{t("nothingMissing")}</span>
                  ) : (
                    <span className="ct-warn" title={lacks.join(", ")}>
                      <span className="ct-label">{t("missingCol")}: </span>
                      {lacks.length > NAMED + 1
                        ? t("andMore", { list: lacks.slice(0, NAMED).join(", "), count: lacks.length - NAMED })
                        : lacks.join(", ")}
                    </span>
                  )}
                </td>
                <td className="ct-c-line ct-soft ct-num">
                  <span className="ct-stack">{t("views", { count: nf.format(thesis.viewCount) })}</span>
                  <span className="ct-stack">{t("downloads", { count: nf.format(thesis.downloadCount) })}</span>
                </td>
                <td className="ct-c-line">
                  <ThesisDownloadControl thesis={thesis} canEdit={canEdit} />
                </td>
                <td className="ct-c-acts">
                  <div className="ct-acts">
                    {thesis.status === "published" && (
                      <Link
                        href={thesisHref(thesis)}
                        target="_blank"
                        className={`adm-act${canEdit ? " ct-wide" : ""}`}
                        aria-label={t("viewNamed", { title: thesis.title })}
                        title={t("viewAction")}
                      >
                        <Eye aria-hidden="true" />
                      </Link>
                    )}
                    {canEdit && (
                      <>
                        <Link href={`/admin/theses/edit/${thesis.id}`} className="adm-act ct-wide" aria-label={t("editNamed", { title: thesis.title })} title={t("editAction")}>
                          <Pencil aria-hidden="true" />
                        </Link>
                        <ThesisActionsMenu thesis={thesis} busy={busy} actions={actions} />
                      </>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
