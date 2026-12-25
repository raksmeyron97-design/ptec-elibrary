"use client";

import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/admin/kit";
import { useLastTarget, useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";

export type BookTarget = { kind: "single"; id: string; title: string } | { kind: "bulk"; ids: string[] };

type Props = { target: BookTarget | null; busy: boolean; onCancel: () => void; onConfirm: () => void };

/** Archiving takes the book off the public site and keeps the record. */
export default function ArchiveEbookDialog({ target, busy, onCancel, onConfirm }: Props) {
  const t = useTranslations("adminEbooks.archiveDialog");
  const shown = useLastTarget(target);
  useReturnFocus(target !== null);
  if (!shown) return null;

  const count = shown.kind === "bulk" ? shown.ids.length : 1;
  return (
    <ConfirmDialog
      open={target !== null}
      tone="brand"
      title={shown.kind === "bulk" ? t("titleBulk", { count }) : t("title")}
      description={shown.kind === "bulk" ? t("bodyBulk", { count }) : t("body", { title: shown.title })}
      cancelLabel={t("cancel")}
      confirmLabel={t("confirm")}
      busyLabel={t("busy")}
      busy={busy}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
