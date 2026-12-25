import Link from "next/link";
import { useTranslations } from "next-intl";
import { Figures, count } from "@/components/admin/users/parts";
import type { UsersSummary } from "@/lib/admin/users-shared";

/**
 * The directory in five numbers. Each role figure links to the list it counts;
 * Admins counts `admin + super_admin`, so it links to the group `admins`
 * (ROLE_GROUPS), never to `?role=admin`, which leaves the super admin out.
 */
export default function UserStats({ summary, active }: { summary: UsersSummary; active: number }) {
  const t = useTranslations("adminUsers.stats");
  const { byRole, total } = summary;
  const share = total > 0 ? Math.round((byRole.reader / total) * 1000) / 10 : 0;
  const link = (role: string, text: string) => (
    <Link href={`/admin/users?role=${role}`}>{text}</Link>
  );

  return (
    <Figures
      label={t("label")}
      items={[
        { key: "total", value: count(total), label: t("total"), note: t("active", { count: count(active) }) },
        { key: "readers", value: count(byRole.reader), label: link("reader", t("readers")), note: t("share", { percent: share }) },
        {
          key: "staff",
          value: count(byRole.staff + byRole.librarian),
          label: t("workers"),
          note: (
            <>
              {link("librarian", t("librarianCount", { count: byRole.librarian }))}
              {", "}
              {link("staff", t("staffCount", { count: byRole.staff }))}
            </>
          ),
        },
        {
          key: "admins",
          value: count(byRole.admin + byRole.super_admin),
          label: link("admins", t("admins")),
          note: t("superCount", { count: byRole.super_admin }),
        },
        { key: "new", value: count(summary.newThisMonth), label: t("newThisMonth"), note: t("lastMonth", { count: count(summary.newLastMonth) }) },
      ]}
    />
  );
}
