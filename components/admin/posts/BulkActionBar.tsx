"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Archive, CheckCircle2, Tag, Trash2, XCircle } from "lucide-react";
import BulkBar from "@/components/admin/content/BulkBar";
import Pick from "@/components/admin/content/Pick";
import { CATEGORIES } from "@/lib/admin/posts-shared";

export default function BulkActionBar({
  count,
  busy,
  onPublish,
  onUnpublish,
  onChangeCategory,
  onArchive,
  onDelete,
  onClear,
}: {
  count: number;
  busy: boolean;
  onPublish: () => void;
  onUnpublish: () => void;
  onChangeCategory: (category: string) => void;
  onArchive: () => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  const t = useTranslations("adminPosts.bulk");
  const tCategory = useTranslations("adminPosts.categories");
  const [picking, setPicking] = useState(false);
  const [category, setCategory] = useState<string>(CATEGORIES[0]);

  return (
    <BulkBar
      label={t("toolbarLabel")}
      selected={t("selected", { count })}
      clearLabel={t("clearSelection")}
      onClear={onClear}
      extra={
        picking && (
          <form
            className="ct-bulk-pick"
            onSubmit={(e) => {
              e.preventDefault();
              setPicking(false);
              onChangeCategory(category);
            }}
          >
            <span>{t("moveTo")}</span>
            <Pick
              name="bulk-category"
              label={t("moveTo")}
              value={category}
              onChange={setCategory}
              options={CATEGORIES.map((c) => ({ value: c, label: tCategory(c) }))}
            />
            <button type="submit" className="adm-btn adm-btn--main" disabled={busy}>
              {t("applyTo", { count })}
            </button>
          </form>
        )
      }
    >
      <button type="button" className="adm-link" disabled={busy} onClick={onPublish}>
        <CheckCircle2 aria-hidden="true" /> {t("publish")}
      </button>
      <button type="button" className="adm-link" disabled={busy} onClick={onUnpublish}>
        <XCircle aria-hidden="true" /> {t("unpublish")}
      </button>
      <button type="button" className="adm-link" disabled={busy} aria-expanded={picking} onClick={() => setPicking((v) => !v)}>
        <Tag aria-hidden="true" /> {t("changeCategory")}
      </button>
      <button type="button" className="adm-link" disabled={busy} onClick={onArchive}>
        <Archive aria-hidden="true" /> {t("archive")}
      </button>
      <button type="button" className="adm-link ct-red" disabled={busy} onClick={onDelete}>
        <Trash2 aria-hidden="true" /> {t("delete")}
      </button>
    </BulkBar>
  );
}
