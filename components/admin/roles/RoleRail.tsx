"use client";

import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import type { AppRole } from "@/lib/types/roles";
import { FormSelect } from "@/components/admin/kit/form";
import { count } from "@/components/admin/users/parts";
import { accessSummary, isLockedRole, type PermMatrix } from "@/lib/admin/roles-shared";

/** Selection: the compare view, or one role's pane. */
export type RailSelection = "compare" | AppRole;

/**
 * Which role is on screen: a list beside the permissions, a dropdown where
 * there is no room for one. The order never changes with the data, so the
 * target stays where it was.
 */
export default function RoleRail({
  allRoles,
  roleCounts,
  matrix,
  selected,
  pendingByRole,
  onSelect,
}: {
  allRoles: AppRole[];
  roleCounts: Record<AppRole, number>;
  matrix: PermMatrix;
  selected: AppRole;
  /** role → number of unsaved changes, so the list shows where the work is. */
  pendingByRole: Partial<Record<AppRole, number>>;
  onSelect: (next: AppRole) => void;
}) {
  const t = useTranslations("adminRoles.rail");
  const tOverview = useTranslations("adminRoles.overview");
  const tBar = useTranslations("adminRoles.actionBar");
  const tRoles = useTranslations("adminUsers.roles");

  return (
    <nav aria-label={t("choose")} className="role-rail">
      <ul>
        {allRoles.map((role) => {
          const { write, read } = accessSummary(matrix, role);
          const people = roleCounts[role] ?? 0;
          const pending = pendingByRole[role] ?? 0;
          return (
            <li key={role}>
              <button type="button" onClick={() => onSelect(role)} aria-pressed={selected === role}>
                <b>
                  {tRoles(role)}
                  {isLockedRole(role) && <Lock size={15} aria-hidden="true" />}
                </b>
                <span>{people === 0 ? t("noUsers") : tOverview("userCount", { count: people })}</span>
                <span>
                  {tOverview("fullCount", { count: count(write) })}, {tOverview("readCount", { count: count(read) })}
                </span>
                {pending > 0 && <span className="adm-word adm-word--wait">{tBar("unsaved", { count: pending })}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <FormSelect
        name=""
        label={t("role")}
        className="role-rail-pick"
        value={selected}
        onChange={(v) => onSelect(v as AppRole)}
        options={allRoles.map((role) => ({
          value: role,
          label: pendingByRole[role] ? `${tRoles(role)} (${tBar("unsaved", { count: pendingByRole[role] })})` : tRoles(role),
        }))}
      />
    </nav>
  );
}
