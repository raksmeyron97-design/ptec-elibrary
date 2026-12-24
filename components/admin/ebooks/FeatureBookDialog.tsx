"use client";

import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/admin/kit";
import EbookCover from "@/components/admin/ebooks/EbookCover";
import { useLastTarget, useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";
import { assessFeatureEligibility, type FeatureEligibilityInput } from "@/lib/books/featured";

export type FeatureTarget = FeatureEligibilityInput & {
  id: string;
  title: string;
  coverUrl: string | null;
  author: string | null;
  /** Where it will land: the current shelf size plus one. */
  nextPosition: number;
};

/**
 * "Add to Featured", with the consequence stated: the book, where it will
 * appear, and the position it will take. Readers see it at once, so the click
 * has to be checkable first.
 *
 * It asks the eligibility question again, with the function the Server Action
 * runs against the live row, rather than trust the menu to have hidden the row.
 */
export default function FeatureBookDialog({
  target,
  busy,
  onCancel,
  onConfirm,
}: {
  target: FeatureTarget | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("adminEbooks.featureDialog");
  const shown = useLastTarget(target);
  useReturnFocus(target !== null);
  if (!shown) return null;

  const { eligible, blockers } = assessFeatureEligibility(shown);
  return (
    <ConfirmDialog
      open={target !== null}
      tone="brand"
      title={t("title")}
      description={
        <>
          <div className="ebk-doc ebk-doc--dialog">
            <EbookCover coverUrl={shown.coverUrl} title={shown.title} />
            <div>
              <div className="adm-title" dir="auto">
                {shown.title}
              </div>
              <div className="adm-meta">{shown.author ?? t("noAuthor")}</div>
            </div>
          </div>
          {eligible ? (
            <>
              <p>{t("destination")}</p>
              <p className="adm-meta">{t("position", { position: shown.nextPosition })}</p>
            </>
          ) : (
            <p className="ebk-warn">{t(`blocked.${blockers[0]}`)}</p>
          )}
        </>
      }
      confirmLabel={t("confirm")}
      busyLabel={t("busy")}
      busy={busy || !eligible}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
