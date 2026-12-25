"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import Popup from "@/components/admin/content/Popup";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/admin/kit/form";
import type { AnnouncementDetail } from "@/lib/admin/announcements/query";
import { EDITABLE_STATUSES, type AnnouncementListRow } from "@/lib/admin/announcements/shared";
import AnnouncementReport from "./AnnouncementReport";

export default function AnnouncementPreview({
  open,
  row,
  detail,
  canEdit,
  onClose,
}: {
  open: boolean;
  row: AnnouncementListRow | null;
  /** null while it is on its way. */
  detail: AnnouncementDetail | "failed" | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("adminAnnouncements");
  const editable = row && canEdit && EDITABLE_STATUSES.includes(row.status);
  return (
    <Popup
      open={open}
      onClose={onClose}
      title={row?.titleEn ?? ""}
      size="l"
      foot={
        row && (
          <>
            <Link href={`/admin/announcements/${row.id}`} className={BTN_SECONDARY}>{t("actions.view")}</Link>
            {editable && <Link href={`/admin/announcements/${row.id}/edit`} className={BTN_PRIMARY}>{t("actions.edit")}</Link>}
          </>
        )
      }
    >
      {detail === "failed" ? (
        <p role="alert" className="af-note af-note--bad">{t("loadError")}</p>
      ) : detail ? (
        <AnnouncementReport detail={detail} />
      ) : (
        <div className="skeleton h-64 rounded" aria-hidden="true" />
      )}
    </Popup>
  );
}
