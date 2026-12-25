"use client";

import { useTranslations } from "next-intl";
import { useLastTarget, useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";
import { ConfirmDialog } from "@/components/admin/kit";

export type DeleteTarget = { kind: "single"; id: string; title: string } | { kind: "bulk"; ids: string[] };

export default function DeletePostDialog({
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
  const t = useTranslations("adminPosts.deleteDialog");
  const shown = useLastTarget(target);
  useReturnFocus(target !== null);
  const count = shown?.kind === "bulk" ? shown.ids.length : 1;
  const bulk = shown?.kind === "bulk";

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
