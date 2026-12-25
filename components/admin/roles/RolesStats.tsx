"use client";

import { useTranslations } from "next-intl";
import { Figures, count } from "@/components/admin/users/parts";

/** What the page is about, in four numbers. */
export default function RolesStats({
  roleCount,
  permissionCount,
  totalUsers,
  panelUsers,
  lastUpdatedLabel,
  lastUpdatedBy,
}: {
  roleCount: number;
  permissionCount: number;
  totalUsers: number;
  /** People whose role opens the admin panel. */
  panelUsers: number;
  lastUpdatedLabel: string | null;
  lastUpdatedBy: string | null;
}) {
  const t = useTranslations("adminRoles.stats");
  const tHeader = useTranslations("adminRoles.header");
  return (
    <Figures
      label={t("label")}
      items={[
        { key: "roles", value: roleCount, label: t("roles"), note: t("oneLocked") },
        { key: "features", value: permissionCount, label: t("features"), note: t("threeLevels") },
        { key: "people", value: count(totalUsers), label: t("people"), note: t("canOpenAdmin", { count: count(panelUsers) }) },
        {
          key: "updated",
          value: lastUpdatedLabel ?? "—",
          label: t("lastUpdated"),
          note: lastUpdatedLabel ? (lastUpdatedBy ? `${tHeader("by")} ${lastUpdatedBy}` : undefined) : tHeader("defaultMatrix"),
        },
      ]}
    />
  );
}
