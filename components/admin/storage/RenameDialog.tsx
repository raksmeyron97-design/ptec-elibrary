"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { ERROR_CLASS, HINT_CLASS, INPUT_CLASS, LABEL_CLASS } from "@/components/admin/kit/form";
import StorageDialogShell from "./StorageDialogShell";
import type { StorageFile } from "@/lib/types/storage";

export default function RenameDialog({
  file,
  busy,
  error,
  onClose,
  onRename,
}: {
  file: StorageFile | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onRename: (name: string) => void;
}) {
  const t = useTranslations("adminStorage.rename");
  const [name, setName] = useState(file?.name ?? "");

  useEffect(() => { setName(file?.name ?? ""); }, [file]);

  return (
    <StorageDialogShell open={!!file} title={t("title")} busy={busy} onClose={onClose} footer={
      <>
        <button type="button" onClick={onClose} disabled={busy} className="adm-btn">{t("cancel")}</button>
        <button type="button" onClick={() => name.trim() && onRename(name.trim())} disabled={busy || !name.trim()} className="adm-btn adm-btn--main">
          {t("save")}
        </button>
      </>
    }>
      <label className={LABEL_CLASS} htmlFor="rename-name">{t("name")}</label>
      <input
        id="rename-name"
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) onRename(name.trim()); }}
        className={INPUT_CLASS}
        maxLength={200}
      />
      <p className={HINT_CLASS}>{t("note")}</p>
      {error && <p className={ERROR_CLASS} role="alert">{error}</p>}
    </StorageDialogShell>
  );
}
