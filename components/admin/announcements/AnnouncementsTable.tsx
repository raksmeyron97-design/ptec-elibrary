"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Pencil, Pin } from "lucide-react";
import { day, dayTime } from "@/components/admin/content/dates";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { EDITABLE_STATUSES, type AnnouncementListRow } from "@/lib/admin/announcements/shared";
import AnnouncementActionsMenu, { type AnnouncementRowActions } from "./AnnouncementActionsMenu";
import { PushBar } from "./AnnouncementReport";
import PlaceIcons from "./PlaceIcons";
import { PRIORITY_WORD, STATUS_WORD } from "./words";

/** The announcements. On a narrow screen the row folds into a block. */
export default function AnnouncementsTable({
  rows,
  selectedIds,
  busyId,
  canEdit,
  onToggleSelect,
  onToggleSelectAll,
  actions,
}: {
  rows: AnnouncementListRow[];
  selectedIds: Set<string>;
  busyId: string | null;
  canEdit: boolean;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  actions: AnnouncementRowActions;
}) {
  const t = useTranslations("adminAnnouncements.table");
  const tAct = useTranslations("adminAnnouncements.actions");
  const tStatus = useTranslations("adminAnnouncements.status");
  const tType = useTranslations("adminAnnouncements.type");
  const tAudience = useTranslations("adminAnnouncements.filters.audience");
  const tRole = useTranslations("adminAnnouncements.role");
  const locale = useLocale();
  const nf = numberFormat(locale);

  function when(row: AnnouncementListRow): string {
    if (row.status === "scheduled") return dayTime(row.scheduledAt, locale);
    if ((row.status === "active" || row.status === "partially_delivered") && row.expiresAt) return t("until", { date: dayTime(row.expiresAt, locale) });
    if (row.publishedAt) return day(row.publishedAt, locale);
    return t("created", { date: day(row.createdAt, locale) });
  }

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
            <th scope="col">{t("announcement")}</th>
            <th scope="col" style={{ width: 178 }}>{t("status")}</th>
            <th scope="col" style={{ width: 112 }}>{t("channels")}</th>
            <th scope="col" style={{ width: 146 }}>{t("audience")}</th>
            <th scope="col" style={{ width: 160 }}>{t("delivery")}</th>
            {canEdit && (
              <th scope="col" style={{ width: 82 }}>
                <span className="sr-only">{t("actionsCol")}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const busy = busyId === row.id;
            const title = (locale === "km" && row.titleKm?.trim()) || row.titleEn;
            return (
              <tr key={row.id} data-selected={selectedIds.has(row.id) || undefined} aria-busy={busy || undefined}>
                {canEdit && (
                  <td className="ct-c-check">
                    <label className="ct-check">
                      <input type="checkbox" checked={selectedIds.has(row.id)} onChange={() => onToggleSelect(row.id)} />
                      <span className="sr-only">{t("selectOne", { name: row.internalName })}</span>
                    </label>
                  </td>
                )}
                <td className="ct-c-main">
                  <button type="button" className="adm-title text-start" dir="auto" onClick={() => actions.onPreview(row)}>
                    {title}
                  </button>
                  <div className="ct-tags">
                    {row.priority !== "normal" && <span className={PRIORITY_WORD[row.priority]}>{t(`priorityShort.${row.priority}`)}</span>}
                    <span>{tType(row.type)}</span>
                    {row.pinned && (
                      <span className="ct-gold">
                        <Pin aria-hidden="true" /> {t("pinned")}
                      </span>
                    )}
                    {!row.titleKm?.trim() && <span className="ct-warn">{t("enOnly")}</span>}
                  </div>
                </td>
                <td className="ct-c-line">
                  <span className={`ct-stack ${STATUS_WORD[row.status]} whitespace-normal`}>{tStatus(row.status)}</span>
                  <span className="ct-stack adm-meta">{when(row)}</span>
                </td>
                <td className="ct-c-line">
                  <PlaceIcons on={{ inApp: row.channelInApp, banner: row.channelBanner, push: row.channelPush }} />
                </td>
                <td className="ct-c-line ct-soft">
                  {row.audienceType === "role" && row.audienceRoles.length > 0
                    ? row.audienceRoles.map((role) => (tRole.has(role) ? tRole(role) : role)).join(", ")
                    : tAudience(row.audienceType)}
                </td>
                <td className="ct-c-line ct-soft ct-num">
                  {row.delivery ? (
                    <>
                      <span className="ct-stack">{t("sentOf", { sent: nf.format(row.delivery.sent), total: nf.format(row.delivery.total) })}</span>
                      <PushBar sent={row.delivery.sent} failed={row.delivery.failed} total={row.delivery.total} />
                      {row.delivery.failed > 0 && <span className="ct-stack ct-red">{t("failedCount", { count: row.delivery.failed })}</span>}
                    </>
                  ) : (
                    t(row.channelPush ? "pending" : "noPush")
                  )}
                </td>
                {canEdit && (
                  <td className="ct-c-acts">
                    <div className="ct-acts">
                      {EDITABLE_STATUSES.includes(row.status) && (
                        <Link href={`/admin/announcements/${row.id}/edit`} className="adm-act ct-wide" aria-label={tAct("editFor", { name: row.internalName })} title={tAct("edit")}>
                          <Pencil aria-hidden="true" />
                        </Link>
                      )}
                      <AnnouncementActionsMenu row={row} busy={busy} actions={actions} />
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
