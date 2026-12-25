"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Eye } from "lucide-react";
import { BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, ButtonBusy, SaveStatus, StickyActionBar } from "@/components/admin/kit/form";
import type { AutosaveStatus } from "@/components/admin/posts/usePostAutosave";
import type { PostStatus } from "@/lib/admin/posts-shared";

/**
 * The bar with Save. The save buttons are real submit buttons told apart by
 * `name="intent"`: "Save as Draft" always saves a draft, whatever is chosen
 * beside the form, and the main button follows that choice.
 */
export default function PostFormStickyActions({
  isEdit,
  status,
  scheduledAtSet,
  wasPublished,
  submitting,
  progress,
  onPreview,
  autosaveStatus,
  idleText,
}: {
  isEdit: boolean;
  status: PostStatus;
  scheduledAtSet: boolean;
  wasPublished: boolean;
  submitting: boolean;
  /** "Uploading image 2 of 4…" while the post is being saved. */
  progress: string;
  onPreview: () => void;
  autosaveStatus: AutosaveStatus;
  idleText: string;
}) {
  const t = useTranslations("adminPostForm.actions");
  const primary =
    status === "published"
      ? wasPublished ? t("update") : t("publish")
      : status === "scheduled" ? t("schedule") : isEdit ? t("saveChanges") : t("saveDraft");

  return (
    <StickyActionBar
      status={
        submitting ? (
          <span role="status">{progress}</span>
        ) : autosaveStatus === "saved" ? (
          <span role="status">{t("autosave.saved")}</span>
        ) : (
          <SaveStatus
            state={autosaveStatus === "unsaved" ? "dirty" : autosaveStatus === "error" ? "error" : autosaveStatus === "saving" ? "saving" : "idle"}
            labels={{
              idle: idleText,
              dirty: t("autosave.unsaved"),
              saving: t("autosave.saving"),
              error: t("autosave.error"),
              savedAgo: () => t("autosave.saved"),
            }}
          />
        )
      }
    >
      <Link href="/admin/posts" className={`${BTN_QUIET} max-sm:hidden`}>
        {t("cancel")}
      </Link>
      {status !== "draft" && (
        <button type="submit" name="intent" value="draft" disabled={submitting} className={BTN_SECONDARY}>
          {isEdit && wasPublished ? t("unpublish") : t("saveAsDraft")}
        </button>
      )}
      <button type="button" onClick={onPreview} disabled={submitting} className={BTN_SECONDARY} title={t("preview")}>
        <Eye className="h-4 w-4" aria-hidden="true" />
        <span className="max-sm:sr-only">{t("preview")}</span>
      </button>
      <button type="submit" name="intent" value="submit" disabled={submitting || (status === "scheduled" && !scheduledAtSet)} className={BTN_PRIMARY}>
        {submitting ? <ButtonBusy label={t("saving")} /> : primary}
      </button>
    </StickyActionBar>
  );
}
