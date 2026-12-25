import { getAdminIdentity } from "@/lib/auth/admin-identity";
import { hasPermission } from "@/lib/permissions";
import AnnouncementTemplatesClient from "@/components/admin/announcements/AnnouncementTemplatesClient";
import { listAnnouncementTemplates } from "@/lib/admin/announcements/templates";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export const metadata = { title: "Announcement Templates — PTEC Admin" };

export default async function AnnouncementTemplatesPage() {
  await requireRouteAccess("announcements.templates");

  const [identity, templates] = await Promise.all([
    getAdminIdentity(),
    listAnnouncementTemplates(),
  ]);
  const canWrite = identity.isSuperAdmin || identity.role === "super_admin" || hasPermission(identity.perms, "announcements", "write");

  return <AnnouncementTemplatesClient templates={templates} canWrite={canWrite} />;
}
