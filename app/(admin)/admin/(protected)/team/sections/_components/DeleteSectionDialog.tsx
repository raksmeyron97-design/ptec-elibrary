"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import DialogShell from "@/components/admin/roles/DialogShell";
import { BTN_QUIET, ButtonBusy, FormSelect } from "@/components/admin/kit/form";
import { BTN_DANGER_SOLID } from "@/components/admin/kit/form/styles";
import type { TeamSection } from "../../actions";
import { useNames } from "../../_components/parts";

export type DeleteOptions = { moveMembersTo?: string | null; confirmUnlink?: boolean };

/**
 * Deleting a section that still has people asks first what happens to them.
 * Nothing is chosen in advance: the button works only after an answer.
 */
export default function DeleteSectionDialog({
  section,
  members,
  others,
  busy,
  onClose,
  onDelete,
}: {
  section: TeamSection;
  members: number;
  others: TeamSection[];
  busy: boolean;
  onClose: () => void;
  onDelete: (options?: DeleteOptions) => void;
}) {
  const t = useTranslations("adminTeam");
  const names = useNames();
  const [choice, setChoice] = useState<"move" | "unlink" | null>(null);
  const [target, setTarget] = useState("");
  const ready = members === 0 || choice === "unlink" || (choice === "move" && target !== "");

  function confirm() {
    if (members === 0) onDelete();
    else if (choice === "unlink") onDelete({ moveMembersTo: null, confirmUnlink: true });
    else onDelete({ moveMembersTo: target });
  }

  return (
    <DialogShell
      open
      size="sm"
      title={t("section.deleteTitle", { name: names(section).main })}
      busy={busy}
      onClose={onClose}
      closeLabel={t("close")}
      footer={
        <>
          <button type="button" className={BTN_QUIET} onClick={onClose} disabled={busy}>{t("cancel")}</button>
          <button type="button" className={BTN_DANGER_SOLID} onClick={confirm} disabled={busy || !ready}>
            {busy ? <ButtonBusy label={t("section.deleting")} /> : t("section.delete")}
          </button>
        </>
      }
    >
      {members === 0 ? (
        <p>{t("section.deleteEmpty")}</p>
      ) : (
        <fieldset>
          <legend>{t("section.deleteAsk", { count: members })}</legend>
          {others.length > 0 && (
            <label className="af-choice">
              <input type="radio" name="people" checked={choice === "move"} onChange={() => setChoice("move")} />
              <span><b>{t("section.moveThem")}</b></span>
            </label>
          )}
          {choice === "move" && (
            <div className="team-target">
              <FormSelect
                name=""
                label={t("section.moveTo")}
                value={target}
                onChange={setTarget}
                options={others.map((s) => ({ value: s.id, label: names(s).main }))}
              />
            </div>
          )}
          <label className="af-choice">
            <input type="radio" name="people" checked={choice === "unlink"} onChange={() => setChoice("unlink")} />
            <span>
              <b>{t("section.unlink")}</b>
              <small>{t("section.unlinkHint")}</small>
            </span>
          </label>
        </fieldset>
      )}
    </DialogShell>
  );
}
