"use client";

import { useTranslations } from "next-intl";
import { useLastTarget, useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";
import { ConfirmDialog } from "@/components/admin/kit";
import type { UIBook } from "./DuplicateGroupCard";

/**
 * Shows which address will lead where before anything happens. Not in red: a
 * retired record is archived and redirected, and nothing is removed.
 */
export default function RetireDialog({
  target,
  kept,
  busy,
  onCancel,
  onConfirm,
}: {
  target: UIBook | null;
  kept: UIBook;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (id: string) => void;
}) {
  const t = useTranslations("adminDuplicates.retireDialog");
  const shown = useLastTarget(target);
  useReturnFocus(target !== null);
  if (!shown) return null;

  return (
    <ConfirmDialog
      open={target !== null}
      tone="brand"
      title={t("title")}
      description={
        <div className="ebk-explain">
          <p>{t("lead", { title: shown.title })}</p>
          <dl>
            <dt>{t("from")}</dt>
            <dd dir="auto">/books/{shown.slug}</dd>
            <dt>{t("to")}</dt>
            <dd dir="auto">/books/{kept.slug}</dd>
          </dl>
          <ul>
            <li>{t("effectArchive")}</li>
            <li>{t("effectRedirect")}</li>
            <li>{t("effectPreserve")}</li>
            <li>{t("effectAudit")}</li>
          </ul>
        </div>
      }
      confirmLabel={t("confirm")}
      busyLabel={t("busy")}
      busy={busy}
      onCancel={onCancel}
      onConfirm={() => onConfirm(shown.id)}
    />
  );
}
