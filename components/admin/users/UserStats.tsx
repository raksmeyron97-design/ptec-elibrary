import { useTranslations } from "next-intl";
import StatCard from "@/components/admin/dashboard/StatCard";
import type { UsersSummary } from "@/lib/admin/users-shared";
import type { TrendInfo } from "@/lib/admin/dashboard";

/**
 * 6 KPI cards for the Users page. Role cards deep-link into the matching
 * filtered view. Free library → no membership/subscription cards.
 *
 * The Admins tile counts `admin + super_admin` and therefore links to
 * `?role=admins`, the GROUP (see ROLE_GROUPS). It used to link to
 * `?role=admin`, so the tile and the list it opened disagreed the moment the
 * library had a super admin — which it always does.
 */
export default function UserStats({ summary }: { summary: UsersSummary }) {
  const t = useTranslations("adminUsers.stats");
  const { byRole } = summary;

  const trend: TrendInfo | undefined =
    summary.newLastMonth > 0
      ? {
          direction: summary.newThisMonth >= summary.newLastMonth ? "up" : "down",
          value: `${summary.newThisMonth >= summary.newLastMonth ? "+" : ""}${summary.newThisMonth - summary.newLastMonth}`,
          label: t("vsLastMonth"),
          mode: "absolute",
        }
      : undefined;

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      <StatCard title={t("total")} value={summary.total} href="/admin/users" />
      <StatCard title={t("readers")} value={byRole.reader} href="/admin/users?role=reader" />
      <StatCard title={t("staff")} value={byRole.staff} href="/admin/users?role=staff" />
      <StatCard title={t("librarians")} value={byRole.librarian} href="/admin/users?role=librarian" />
      <StatCard title={t("admins")} value={byRole.admin + byRole.super_admin} href="/admin/users?role=admins" />
      <StatCard title={t("newThisMonth")} value={summary.newThisMonth} trend={trend} />
    </div>
  );
}
