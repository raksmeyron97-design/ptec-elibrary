"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Megaphone, SearchX } from "lucide-react";
import { CanDo } from "@/components/admin/access/AdminCapabilities";
import { EmptyState } from "@/components/admin/kit";

export function AnnouncementEmptyState() {
  const t = useTranslations("adminAnnouncements.empty");
  return (
    <EmptyState
      icon={<Megaphone />}
      title={t("noneTitle")}
      description={t("noneDescription")}
      action={
        <CanDo action="announcements.edit">
          <Link href="/admin/announcements/new" className="adm-btn adm-btn--main">{t("createFirst")}</Link>
        </CanDo>
      }
    />
  );
}

export function AnnouncementNoResultsState() {
  const t = useTranslations("adminAnnouncements.empty");
  return <EmptyState icon={<SearchX />} title={t("noResultsTitle")} description={t("noResultsDescription")} />;
}
