import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { getAdminIdentity } from "@/lib/auth/admin-identity";
import { hasPermission } from "@/lib/permissions";
import AnnouncementComposer from "@/components/admin/announcements/composer/AnnouncementComposer";
import { stageOf } from "@/components/admin/announcements/composer/composer-stage";
import { day } from "@/components/admin/content/dates";
import { getAnnouncementDetail } from "@/lib/admin/announcements/query";
import { rowToComposerInput } from "@/lib/admin/announcements/mapping";
import { EDITABLE_STATUSES, normalizeStatus } from "@/lib/admin/announcements/shared";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export const metadata = { title: "Edit Announcement — PTEC Admin" };

export default async function EditAnnouncementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  await requireRouteAccess("announcements.edit");

  const [t, locale, identity, { id }, sp] = await Promise.all([
    getTranslations("adminAnnouncements.composer"),
    getLocale(),
    getAdminIdentity(),
    params,
    searchParams,
  ]);
  const canPush = identity.isSuperAdmin || identity.role === "super_admin" || hasPermission(identity.perms, "announcements_push", "write");

  const detail = await getAnnouncementDetail(id);
  if (!detail) notFound();

  const status = normalizeStatus(detail.row.status);
  if (!EDITABLE_STATUSES.includes(status)) redirect(`/admin/announcements/${id}`);

  return (
    <AnnouncementComposer
      mode="edit"
      announcementId={id}
      initial={rowToComposerInput(detail.row)}
      initialStage={stageOf(sp.step)}
      canPush={canPush}
      status={status}
      description={t("editDescription", { name: detail.row.internal_name, date: day(detail.row.updated_at, locale) })}
    />
  );
}
