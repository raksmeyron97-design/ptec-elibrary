"use client";

import { useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { BTN_PRIMARY, BTN_QUIET, ButtonBusy } from "@/components/admin/kit/form";
import type { AppRole } from "@/lib/types/roles";
import { groupedChanges, type PermChange } from "@/lib/admin/roles-shared";
import DialogShell from "./DialogShell";
import { PermWord } from "./PermControl";
import { useResourceText } from "./useResourceText";

/**
 * The confirmation step — now the only route to a write.
 *
 * Changes are bucketed by role rather than listed flat: an editor who worked
 * across three roles is being asked "is this what you meant for each of them?",
 * and a flat list of nineteen rows cannot be checked against that question.
 */
export default function ChangeReviewDialog({
  open,
  changes,
  allRoles,
  saving,
  onClose,
  onConfirm,
}: {
  open: boolean;
  changes: PermChange[];
  allRoles: AppRole[];
  saving: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("adminRoles.review");
  const tGroups = useTranslations("adminRoles.groups");
  const tRoles = useTranslations("adminUsers.roles");
  const res = useResourceText();
  const buckets = groupedChanges(changes, allRoles);

  return (
    <DialogShell
      open={open}
      title={t("title")}
      subtitle={t("summary", { count: changes.length })}
      busy={saving}
      onClose={onClose}
      closeLabel={t("close")}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={saving} className={BTN_QUIET}>
            {t("keepEditing")}
          </button>
          <button type="button" onClick={onConfirm} disabled={saving || changes.length === 0} className={BTN_PRIMARY}>
            {saving ? <ButtonBusy label={t("saving")} /> : t("confirmSave")}
          </button>
        </>
      }
    >
      {buckets.map(({ role, groups }) => (
        <section key={role} className="role-review">
          <h3 className="ppl-h">
            {tRoles(role)}{" "}
            <span className="ppl-later">{t("roleCount", { count: groups.reduce((n, g) => n + g.changes.length, 0) })}</span>
          </h3>
          {groups.map((group) => (
            <div key={group.id}>
              <h4>{tGroups(group.id)}</h4>
              <ul className="ppl-rows">
                {group.changes.map((c) => (
                  <li key={`${c.role}:${c.resource}`} className="ppl-between">
                    <b>{res.label(c.resource)}</b>
                    <span className="role-move">
                      <PermWord level={c.from} />
                      <ArrowRight aria-hidden="true" />
                      <PermWord level={c.to} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </DialogShell>
  );
}
