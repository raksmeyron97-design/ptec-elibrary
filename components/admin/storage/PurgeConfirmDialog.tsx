"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { HINT_CLASS, INPUT_CLASS, LABEL_CLASS } from "@/components/admin/kit/form";
import { BTN_DANGER_SOLID } from "@/components/admin/kit/form/styles";
import StorageDialogShell from "./StorageDialogShell";
import type { StorageFile } from "@/lib/types/storage";

/** Permanent deletion needs more friction than an ordinary confirm dialog —
 *  typing the literal word DELETE, not just clicking a button — because it
 *  is the one storage action with no undo. */
export default function PurgeConfirmDialog({
  file,
  busy,
  onClose,
  onConfirm,
}: {
  file: StorageFile | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("adminStorage.purgeDialog");
  const [confirmText, setConfirmText] = useState("");

  useEffect(() => { setConfirmText(""); }, [file]);

  return (
    <StorageDialogShell open={!!file} title={t("title")} busy={busy} onClose={onClose} footer={
      <>
        <button type="button" onClick={onClose} disabled={busy} className="adm-btn">{t("cancel")}</button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy || confirmText.trim().toUpperCase() !== "DELETE"}
          className={BTN_DANGER_SOLID}
        >
          {t("confirm")}
        </button>
      </>
    }>
      <p className="ains-prose mb-4">{t("body", { name: file?.originalName ?? "" })}</p>
      <label className={`${LABEL_CLASS} mt-4`} htmlFor="purge-confirm-input">{t("confirmLabel")}</label>
      <input
        id="purge-confirm-input"
        type="text"
        value={confirmText}
        onChange={(e) => setConfirmText(e.target.value)}
        placeholder={t("confirmPlaceholder")}
        autoComplete="off"
        className={INPUT_CLASS}
      />
      <p className={HINT_CLASS}>{t("restrictedNotice")}</p>
    </StorageDialogShell>
  );
}
