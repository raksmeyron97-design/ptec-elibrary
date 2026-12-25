"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ExternalLink, Eye, X } from "lucide-react";
import type { ReviewItem } from "@/app/actions/review";

/**
 * The document itself, inside the record. Loaded only when asked for, so
 * looking through the queue costs no PDF downloads. The browser's own viewer is
 * enough: the reviewer checks that the file opens and matches the metadata.
 */
export default function RecordFile({ item }: { item: ReviewItem }) {
  const t = useTranslations("adminReview.details");
  const [open, setOpen] = useState(false);

  return (
    <section className="rev-part">
      <h3>{t("file")}</h3>
      <div className="rev-links">
        <button type="button" className="adm-link" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <X aria-hidden="true" /> : <Eye aria-hidden="true" />}
          {open ? t("closeFile") : t("openFile")}
        </button>
        <a href={item.fileHref} target="_blank" rel="noreferrer" className="adm-link">
          {t("openFileNewTab")}
          <ExternalLink aria-hidden="true" />
        </a>
      </div>
      {open && <iframe src={item.fileHref} title={t("filePreviewTitle", { title: item.title })} className="rev-file" />}
    </section>
  );
}
