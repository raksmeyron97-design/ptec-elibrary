"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog as KitConfirmDialog } from "@/components/admin/kit";
import { BTN_PRIMARY, BTN_QUIET } from "@/components/admin/kit/form/styles";
import DialogShell from "@/components/admin/roles/DialogShell";
import { ALL_ROLES, type AppRole } from "@/lib/types/roles";
import { userLabel, type UserRow } from "@/lib/admin/users-shared";

// ── Confirm ──────────────────────────────────────────────────────────────────
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("adminUsers.dialogs");
  return (
    <KitConfirmDialog
      open
      title={title}
      description={body}
      tone={danger ? "danger" : "brand"}
      confirmLabel={confirmLabel}
      busyLabel={t("working")}
      cancelLabel={t("cancel")}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

// ── Assign role ──────────────────────────────────────────────────────────────
export function RoleDialog({
  user,
  canAssignAdmin,
  busy,
  onConfirm,
  onCancel,
}: {
  user: UserRow;
  canAssignAdmin: boolean;
  busy: boolean;
  onConfirm: (role: AppRole) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("adminUsers.dialogs");
  const tRoles = useTranslations("adminUsers.roles");
  const tRoleDesc = useTranslations("adminUsers.roleDescriptions");
  const [role, setRole] = useState<AppRole>(user.role);
  return (
    <DialogShell
      open
      size="sm"
      title={t("assignRole")}
      subtitle={<>{t("chooseFor")} <b>{userLabel(user)}</b></>}
      busy={busy}
      onClose={onCancel}
      closeLabel={t("close")}
      footer={
        <>
          <button type="button" onClick={onCancel} disabled={busy} className={BTN_QUIET}>{t("cancel")}</button>
          <button type="button" disabled={busy || role === user.role} onClick={() => onConfirm(role)} className={BTN_PRIMARY}>
            {busy ? t("saving") : t("saveRole")}
          </button>
        </>
      }
    >
      <div role="radiogroup" aria-label={t("assignRole")} className="ppl-choices">
        {ALL_ROLES.map((r) => {
          const disabled = (r === "admin" || r === "super_admin") && !canAssignAdmin;
          return (
            <label key={r} className="af-choice" aria-disabled={disabled || undefined}>
              <input type="radio" name="assign-role" value={r} checked={role === r} disabled={disabled} onChange={() => setRole(r)} />
              <span>
                <b>{tRoles(r)}</b>
                {disabled && <span className="ppl-quiet"> ({t("superAdminOnly")})</span>}
                <small>{tRoleDesc(r)}</small>
              </span>
            </label>
          );
        })}
      </div>
    </DialogShell>
  );
}
