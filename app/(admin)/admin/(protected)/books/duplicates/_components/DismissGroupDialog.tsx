"use client";

import { useTranslations } from "next-intl";
import { useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";
import { ConfirmDialog } from "@/components/admin/kit";

const MAX_NOTE = 500;

/**
 * "These are not duplicates." The opposite verdict of the retire dialog, and it
 * says so: nothing is archived or redirected, and the Dismissed view undoes it.
 */
export default function DismissGroupDialog({
  open,
  recordCount,
  note,
  onNoteChange,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  recordCount: number;
  note: string;
  onNoteChange: (value: string) => void;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("adminDuplicates");
  useReturnFocus(open);

  return (
    <ConfirmDialog
      open={open}
      tone="brand"
      title={t("dismissDialog.title")}
      description={
        <div className="ebk-explain">
          <p>{t("dismissDialog.lead", { count: recordCount })}</p>
          <ul>
            <li>{t("dismissDialog.effectHide")}</li>
            <li>{t("dismissDialog.effectKeep")}</li>
            <li>{t("dismissDialog.effectUndo")}</li>
          </ul>
          <label>
            {t("dismissDialog.noteLabel")}
            <textarea
              className="ebk-input"
              value={note}
              onChange={(event) => onNoteChange(event.target.value.slice(0, MAX_NOTE))}
              rows={2}
              maxLength={MAX_NOTE}
              disabled={busy}
              placeholder={t("dismissDialog.notePlaceholder")}
            />
          </label>
          <p className="adm-meta">{t("dismissDialog.noteHint")}</p>
        </div>
      }
      confirmLabel={t("dismissDialog.confirm")}
      busyLabel={t("dismissDialog.busy")}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
