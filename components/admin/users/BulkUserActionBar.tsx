"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { UserCog, Ban, Trash2 } from "lucide-react";
import { ALL_ROLES, type AppRole } from "@/lib/types/roles";

export default function BulkUserActionBar({
  count,
  busy,
  canAssignAdmin,
  onAssignRole,
  onSuspend,
  onDelete,
  exportMenu,
  onClear,
}: {
  count: number;
  busy: boolean;
  canAssignAdmin: boolean;
  onAssignRole: (role: AppRole) => void;
  onSuspend: () => void;
  onDelete: () => void;
  /** Export menu for the selected rows (see components/admin/ExportMenu). */
  exportMenu: ReactNode;
  onClear: () => void;
}) {
  const t = useTranslations("adminUsers.bulk");
  const tRoles = useTranslations("adminUsers.roles");
  const picker = useRef<HTMLDivElement>(null);
  const [rolePickerOpen, setRolePickerOpen] = useState(false);

  useEffect(() => {
    if (!rolePickerOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (!picker.current?.contains(e.target as Node)) setRolePickerOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setRolePickerOpen(false);
      picker.current?.querySelector("button")?.focus();
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [rolePickerOpen]);

  if (count === 0) return null;

  return (
    <div role="toolbar" aria-label={t("toolbarLabel")} className="ppl-chosen">
      <b aria-live="polite">{t("selected", { count })}</b>
      <div ref={picker} className="adm-menu">
        <button
          type="button"
          disabled={busy}
          onClick={() => setRolePickerOpen((v) => !v)}
          aria-haspopup="dialog"
          aria-expanded={rolePickerOpen}
          className="adm-link"
        >
          <UserCog aria-hidden="true" /> {t("assignRole")}
        </button>
        {rolePickerOpen && (
          <div role="dialog" aria-label={t("assignRole")} className="adm-pop ppl-pop" style={{ left: 0, right: "auto" }}>
            {ALL_ROLES.map((r) => {
              const disabled = (r === "admin" || r === "super_admin") && !canAssignAdmin;
              return (
                <button
                  key={r}
                  type="button"
                  disabled={disabled}
                  onClick={() => { onAssignRole(r); setRolePickerOpen(false); }}
                  className="adm-pop-row"
                >
                  {tRoles(r)}
                  {disabled && <span className="ppl-quiet">{t("superAdminOnly")}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {exportMenu}
      <button type="button" disabled={busy} onClick={onSuspend} className="adm-link">
        <Ban aria-hidden="true" /> {t("suspend")}
      </button>
      <button type="button" disabled={busy} onClick={onDelete} className="adm-link ppl-danger">
        <Trash2 aria-hidden="true" /> {t("delete")}
      </button>
      <button type="button" onClick={onClear} className="adm-link">
        {t("clearSelection")}
      </button>
    </div>
  );
}
