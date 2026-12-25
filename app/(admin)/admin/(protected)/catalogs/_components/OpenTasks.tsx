"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { ClipboardList } from "lucide-react";
import CatalogDialog from "./CatalogDialog";

/** The button beside "Librarian review" and the popup with the counts it opens. */
export default function OpenTasks({ children }: { children: React.ReactNode }) {
  const t = useTranslations("adminCatalog.list.work");
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" className="adm-link" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <ClipboardList aria-hidden="true" />
        {t("open")}
      </button>
      <CatalogDialog open={open} onClose={close} title={t("open")} note={<p className="adm-meta">{t("hint")}</p>}>
        {children}
      </CatalogDialog>
    </>
  );
}
