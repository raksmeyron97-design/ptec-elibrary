"use client";

import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/admin/kit";
import type { BookTarget } from "@/components/admin/ebooks/ArchiveEbookDialog";
import { useLastTarget, useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";

type Props = { target: BookTarget | null; busy: boolean; onCancel: () => void; onConfirm: () => void };

/** Deleting cannot be undone, so the dialog also names the way that can. */
export default function DeleteEbookDialog({ target, busy, onCancel, onConfirm }: Props) {
  const t = useTranslations("adminEbooks.deleteDialog");
  const shown = useLastTarget(target);
  useReturnFocus(target !== null);
  if (!shown) return null;

  const bulk = shown.kind === "bulk";
  const count = bulk ? shown.ids.length : 1;
  return (
    <ConfirmDialog
      open={target !== null}
      title={bulk ? t("titleBulk", { count }) : t("title")}
      description={bulk ? t("bodyBulk", { count }) : t("body", { title: shown.title })}
      hint={t("hint")}
      cancelLabel={t("cancel")}
      confirmLabel={bulk ? t("confirmBulk") : t("confirm")}
      busyLabel={t("busy")}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
