"use client";

import { useTranslations } from "next-intl";
import { useLastTarget } from "@/components/admin/ebooks/useReturnFocus";
import { ConfirmDialog } from "@/components/admin/kit";

export type DeleteTarget = { kind: "single"; id: string; title: string } | { kind: "bulk"; ids: string[] };

export default function DeleteThesisDialog({
  target,
  busy,
  onCancel,
  onConfirm,
}: {
  target: DeleteTarget | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("adminTheses.deleteDialog");
  const shown = useLastTarget(target);
  const bulk = shown?.kind === "bulk";
  const count = bulk ? shown.ids.length : 1;

  return (
    <ConfirmDialog
      open={target !== null}
      title={bulk ? t("titleBulk", { count }) : t("title")}
      description={shown?.kind === "single" ? t("body", { title: shown.title }) : t("bodyBulk", { count })}
      hint={t("hint")}
      confirmLabel={bulk ? t("confirmBulk") : t("confirm")}
      busyLabel={t("busy")}
      cancelLabel={t("cancel")}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
