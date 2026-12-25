"use client";

import { useTranslations } from "next-intl";
import { Eye, UserCog, KeyRound, Ban, CircleCheck, Trash2, type LucideIcon } from "lucide-react";
import { userLabel, type UserRow } from "@/lib/admin/users-shared";
import RowMenu from "@/components/admin/users/RowMenu";
import { useCan } from "@/components/admin/access/AdminCapabilities";

export type UserActionIntent =
  | "view"
  | "assignRole"
  | "resetPassword"
  | "suspend"
  | "activate"
  | "delete";

/**
 * What can be done with one account. Emits an intent; the list client opens the
 * matching dialog or runs the action.
 */
export default function UserActionsMenu({
  user,
  busy,
  canManage,
  onIntent,
}: {
  user: UserRow;
  busy: boolean;
  /**
   * May this viewer act on THIS row? False for their own account and, unless
   * they are a super admin, for another super admin's — a per-row reason, shown
   * as a disabled item so the answer to "why not this one?" is on screen.
   *
   * Lacking `users: write` altogether is a different question and gets a
   * different treatment: the items are absent, not greyed. A menu where every
   * item is disabled for the same global reason is noise.
   */
  canManage: boolean;
  onIntent: (intent: UserActionIntent) => void;
}) {
  const t = useTranslations("adminUsers.actions");
  /* The global question, asked directly rather than folded into `canManage`,
     so the two reasons a control is unavailable stay distinguishable: no write
     permission at all → the items are absent; write but not on this row → they
     are disabled with the reason visible beside them. */
  const canWriteUsers = useCan("users.update");
  const suspended = user.status === "disabled" || user.status === "blocked";

  return (
    <RowMenu label={t("menuFor", { name: userLabel(user) })} disabled={busy}>
      {(close) => {
        const item = (intent: UserActionIntent, Icon: LucideIcon, label: string, className = "") => (
          <button
            type="button"
            role="menuitem"
            className={`adm-pop-row ${className}`}
            disabled={intent !== "view" && !canManage}
            onClick={() => { close(); onIntent(intent); }}
          >
            <Icon aria-hidden="true" /> {label}
          </button>
        );
        return (
          <>
            {item("view", Eye, t("viewProfile"))}
            {canWriteUsers && (
              <>
                {item("assignRole", UserCog, t("assignRole"))}
                {item("resetPassword", KeyRound, t("resetPassword"))}
                {suspended ? item("activate", CircleCheck, t("reactivate")) : item("suspend", Ban, t("suspend"))}
                <div className="adm-pop-apart">{item("delete", Trash2, t("delete"), "ppl-danger")}</div>
              </>
            )}
          </>
        );
      }}
    </RowMenu>
  );
}
