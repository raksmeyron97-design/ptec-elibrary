"use client";

import { useTranslations } from "next-intl";
import { ButtonBusy, StickyActionBar, UnsavedPill, BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY } from "@/components/admin/kit/form";
import { REVIEW_INTENT_FIELD, type EditorReview } from "./editor-review";

/** The save bar of the record editor, or of the review workspace around it. */
export default function EditActionBar({
  review,
  loading,
  dirty,
  error,
  saved,
  onLeave,
}: {
  review?: EditorReview;
  loading: boolean;
  dirty: boolean;
  error: string | null;
  saved: string | null;
  /** Go to another page, asking first when there are unsaved edits. */
  onLeave: (href: string) => void;
}) {
  const t = useTranslations("adminCatalog.form");
  const te = useTranslations("adminCatalog.edit");
  const tr = useTranslations("adminCatalog.review");

  const status = error ? <span role="alert" className="ccf-bad">{error}</span>
    : review?.holdNotice ? <span className="ccf-wait">{review.holdNotice}</span>
    : saved ? <span role="status" className="ccf-ok">{saved}</span>
    : dirty ? <UnsavedPill label={te("unsavedChanges")} />
    : te("savedShort");

  if (!review) {
    return (
      <StickyActionBar status={status}>
        <button type="button" disabled={loading} onClick={() => onLeave("/admin/catalogs")} className={BTN_QUIET}>{t("cancel")}</button>
        <button type="submit" disabled={loading || !dirty} className={BTN_PRIMARY}>
          {loading ? <ButtonBusy label={t("saving")} /> : te("saveChanges")}
        </button>
      </StickyActionBar>
    );
  }

  const { prevHref, nextHref } = review;
  const forwardDisabled = loading || !!review.holdNotice;
  return (
    <StickyActionBar status={status}>
      {/* Previous / Skip write nothing; they move inside this queue only. */}
      <button type="button" onClick={() => prevHref && onLeave(prevHref)} disabled={loading || !prevHref} className={BTN_QUIET}>{tr("previous")}</button>
      <button type="button" onClick={() => nextHref && onLeave(nextHref)} disabled={loading || !nextHref} className={BTN_QUIET}>{tr("skip")}</button>
      <button type="submit" name={REVIEW_INTENT_FIELD} value="save" disabled={loading || !dirty} className={BTN_SECONDARY}>{te("saveChanges")}</button>
      <button type="submit" name={REVIEW_INTENT_FIELD} value="next" disabled={forwardDisabled} className={BTN_SECONDARY}>{tr("saveNext")}</button>
      {review.canVerify && (
        <button type="submit" name={REVIEW_INTENT_FIELD} value="verify" disabled={forwardDisabled} className={BTN_PRIMARY}>
          {loading ? <ButtonBusy label={t("saving")} /> : tr("verifyNext")}
        </button>
      )}
    </StickyActionBar>
  );
}
