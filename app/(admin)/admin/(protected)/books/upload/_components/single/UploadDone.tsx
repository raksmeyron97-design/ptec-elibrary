"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { ButtonBusy } from "@/components/admin/kit/form";
import { EBOOKS_BASE_PATH, EBOOKS_REVIEW_PATH } from "@/lib/admin/ebooks-url";

/**
 * Shown while `router.push` resolves the destination, so the librarian gets a
 * confirmation instead of a form that has gone quiet. Nothing is delayed to
 * show it. With a `warning` there is no redirect and no spinner: that is a
 * message to act on, not a status to watch scroll past.
 */
export default function UploadDone({ published, warning }: { published: boolean; warning: string | null }) {
  const t = useTranslations("adminUpload.single");
  const next = published ? t("success.redirectBooks") : t("success.redirectReview");
  return (
    <div role="status" aria-live="polite" className="bkf-done">
      <CheckCircle2 strokeWidth={1.5} aria-hidden="true" />
      <p className="af-h">{t("success.title")}</p>
      <p>{published ? t("success.published") : t("success.pending")}</p>
      {warning ? (
        <>
          <p className="af-note af-note--wait my-3 text-start">{warning}</p>
          <Link href={published ? EBOOKS_BASE_PATH : EBOOKS_REVIEW_PATH} className="adm-link">
            {next}
          </Link>
        </>
      ) : (
        <p className="adm-meta mt-2 inline-flex items-center gap-2">
          <ButtonBusy label={next} />
        </p>
      )}
    </div>
  );
}
