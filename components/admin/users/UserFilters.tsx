"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Pick } from "@/components/admin/users/parts";
import { withUpdatedParams } from "@/lib/admin/users-url";
import { ALL_ROLES } from "@/lib/types/roles";
import {
  USER_SORT_OPTIONS,
  JOINED_RANGE_OPTIONS,
  ROLE_GROUPS,
  STATUS_GROUPS,
  type AccountStatus,
} from "@/lib/admin/users-shared";

const STATUS_KEYS: AccountStatus[] = ["active", "pending", "disabled", "blocked"];

export type UserFiltersValue = {
  role: string;
  status: string;
  joined: string;
  sort: string;
};

/** Role, status, joined and order. Each choice is kept in the address. */
export default function UserFilters({ value }: { value: UserFiltersValue }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("adminUsers");

  const setParam = (key: string, v: string) =>
    router.push(withUpdatedParams(searchParams, { [key]: v === "all" || v === "" ? null : v }));

  return (
    <>
      <Pick
        name="role-filter"
        label={t("filters.byRole")}
        value={value.role || "all"}
        onChange={(v) => setParam("role", v)}
        options={[
          { value: "all", label: t("filters.allRoles") },
          // A group is a tier, not a role, so its name is a filter's own text.
          ...Object.keys(ROLE_GROUPS).map((g) => ({ value: g, label: t(`filters.group_${g}`) })),
          ...ALL_ROLES.map((r) => ({ value: r, label: t(`roles.${r}`) })),
        ]}
      />
      <Pick
        name="status-filter"
        label={t("filters.byStatus")}
        value={value.status || "all"}
        onChange={(v) => setParam("status", v)}
        options={[
          { value: "all", label: t("filters.allStatuses") },
          ...STATUS_KEYS.map((s) => ({ value: s, label: t(`status.${s}`) })),
          ...Object.keys(STATUS_GROUPS).map((g) => ({ value: g, label: t(`filters.group_${g}`) })),
        ]}
      />
      <Pick
        name="joined-filter"
        label={t("filters.byJoined")}
        value={value.joined || "all"}
        onChange={(v) => setParam("joined", v)}
        options={JOINED_RANGE_OPTIONS.map((j) => ({ value: j, label: t(`joined.${j}`) }))}
      />
      <Pick
        name="sort-filter"
        label={t("filters.sortUsers")}
        value={value.sort || "newest"}
        onChange={(v) => setParam("sort", v)}
        options={USER_SORT_OPTIONS.map((s) => ({ value: s, label: t(`sort.${s}`) }))}
      />
    </>
  );
}
