"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ERROR_CLASS, HINT_CLASS, INPUT_CLASS, LABEL_CLASS } from "@/components/admin/kit/form";
import StorageDialogShell from "./StorageDialogShell";

export default function NewFolderDialog({
  open,
  parentFolder,
  busy,
  error,
  onClose,
  onCreate,
}: {
  open: boolean;
  /** '' means creating a new top-level category (rare — most admins create
   *  a subfolder inside one, shown here for context). */
  parentFolder: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onCreate: (name: string) => void;
}) {
  const t = useTranslations("adminStorage.newFolder");
  const tCat = useTranslations("adminStorage.categories");
  const [name, setName] = useState("");
  const topCategory = parentFolder.split("/")[0];
  const parentLabel = parentFolder ? (tCat.has(topCategory) ? tCat(topCategory) : parentFolder) : null;

  return (
    <StorageDialogShell
      open={open}
      title={t("title")}
      busy={busy}
      onClose={() => { setName(""); onClose(); }}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={busy} className="adm-btn">{t("cancel")}</button>
          <button
            type="button"
            onClick={() => name.trim() && onCreate(name.trim())}
            disabled={busy || !name.trim()}
            className="adm-btn adm-btn--main"
          >
            {t("create")}
          </button>
        </>
      }
    >
      {parentLabel && <p className={HINT_CLASS}>{parentLabel}</p>}
      <label className={LABEL_CLASS} htmlFor="new-folder-name">{t("name")}</label>
      <input
        id="new-folder-name"
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) onCreate(name.trim()); }}
        className={INPUT_CLASS}
        maxLength={80}
      />
      {error && <p className={ERROR_CLASS} role="alert">{error}</p>}
    </StorageDialogShell>
  );
}
