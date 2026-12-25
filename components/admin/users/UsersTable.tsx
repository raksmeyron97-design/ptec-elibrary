"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import Avatar from "@/components/ui/Avatar";
import { type UserRow } from "@/lib/admin/users-shared";
import { AgoText, DateText } from "@/components/admin/users/parts";
import { RoleBadge, StatusBadge } from "@/components/admin/users/badges";
import UserActionsMenu, { type UserActionIntent } from "@/components/admin/users/UserActionsMenu";

export default function UsersTable({
  rows,
  selectedIds,
  allSelected,
  busyId,
  currentUserId,
  callerCanAssignAdmin,
  canManageUsers,
  onToggleSelect,
  onToggleSelectAll,
  onOpen,
  onIntent,
}: {
  rows: UserRow[];
  selectedIds: Set<string>;
  allSelected: boolean;
  busyId: string | null;
  currentUserId: string;
  callerCanAssignAdmin: boolean;
  /** `users: write`. Selection only feeds the bulk bar, which is all mutations. */
  canManageUsers: boolean;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  onOpen: (user: UserRow) => void;
  onIntent: (user: UserRow, intent: UserActionIntent) => void;
}) {
  const t = useTranslations("adminUsers.table");

  return (
    <table className="adm-table ppl-table">
      <caption className="sr-only">{t("caption")}</caption>
      <thead>
        <tr>
          {canManageUsers && (
            <th scope="col" className="ppl-cell-tick">
              <label className="ppl-tick">
                <input type="checkbox" checked={allSelected} onChange={onToggleSelectAll} aria-label={t("selectAll")} />
              </label>
            </th>
          )}
          <th scope="col">{t("user")}</th>
          <th scope="col">{t("role")}</th>
          <th scope="col">{t("status")}</th>
          <th scope="col">{t("joined")}</th>
          <th scope="col">{t("lastLogin")}</th>
          <th scope="col" className="ppl-cell-acts"><span className="sr-only">{t("actions")}</span></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((u) => {
          const isMe = u.id === currentUserId;
          const targetIsSuperAdmin = u.isSuperAdmin || u.role === "super_admin";
          const canManage = canManageUsers && !isMe && (!targetIsSuperAdmin || callerCanAssignAdmin);
          const isBusy = busyId === u.id;
          const selected = selectedIds.has(u.id);

          return (
            <tr
              key={u.id}
              data-opens=""
              data-chosen={selected || undefined}
              aria-busy={isBusy || undefined}
              onClick={(e) => {
                // The row opens the quick view; its own controls do their own work.
                if (!(e.target as HTMLElement).closest("a, button, input, label")) onOpen(u);
              }}
            >
              {canManageUsers && (
                <td className="ppl-cell-tick">
                  <label className="ppl-tick">
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => onToggleSelect(u.id)}
                      aria-label={t("selectUser", { name: u.fullName ?? u.email })}
                    />
                  </label>
                </td>
              )}
              <td className="ppl-cell-who">
                <div className="ppl-person">
                  <Avatar url={u.avatarUrl ?? null} name={u.fullName} email={u.email} size={40} />
                  <div>
                    {/* A real link: the profile has to be reachable by keyboard
                        and by "open in new tab", which a clickable row is not. */}
                    <Link
                      href={`/admin/users/${u.id}`}
                      className="ppl-name"
                      title={t("openProfile", { name: u.fullName ?? u.email })}
                    >
                      {u.fullName ?? t("noName")}
                    </Link>
                    {isMe && <span className="ppl-you">{t("you")}</span>}
                    <div className="ppl-mail">{u.email || "—"}</div>
                  </div>
                </div>
              </td>
              <td data-label={t("role")}><RoleBadge role={u.role} /></td>
              <td data-label={t("status")}><StatusBadge status={u.status} /></td>
              <td data-label={t("joined")} className="ppl-when"><DateText iso={u.createdAt} /></td>
              <td data-label={t("lastLogin")} className="ppl-when"><AgoText iso={u.lastLoginAt} /></td>
              <td className="ppl-cell-acts">
                <UserActionsMenu user={u} busy={isBusy} canManage={canManage} onIntent={(intent) => onIntent(u, intent)} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
