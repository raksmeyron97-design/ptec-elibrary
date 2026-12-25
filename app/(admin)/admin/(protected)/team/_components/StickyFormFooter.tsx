"use client";

import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  StickyActionBar,
  ButtonBusy,
  SaveStatus,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_QUIET,
} from "@/components/admin/kit/form";

type StickyFormFooterProps = {
  activeTabIndex: number;
  totalTabs: number;
  onPrev: () => void;
  onNext: () => void;
  onSaveDraft: () => void;
  onSavePublish: () => void;
  onCancel: () => void;
  isDirty: boolean;
  busy: boolean;
  phase: "idle" | "uploading" | "saving";
  isPublished: boolean;
  lastSaved: Date | null;
  /** The last save attempt failed and its banner is up. */
  saveFailed?: boolean;
  /** Auto-save has given up after repeated failures; only a manual save will do. */
  autoSavePaused?: boolean;
};

/** The bar under the member form: where you are, whether it is saved, and the buttons. */
export default function StickyFormFooter({
  activeTabIndex,
  totalTabs,
  onPrev,
  onNext,
  onSaveDraft,
  onSavePublish,
  onCancel,
  isDirty,
  busy,
  phase,
  isPublished,
  lastSaved,
  saveFailed = false,
  autoSavePaused = false,
}: StickyFormFooterProps) {
  const t = useTranslations("adminTeam.form.bar");
  const working = phase === "uploading" ? t("uploading") : t("saving");
  return (
    <StickyActionBar
      status={
        <>
          <span className="team-steps">
            <button type="button" className="adm-act" onClick={onPrev} disabled={activeTabIndex === 0} aria-label={t("previous")}>
              <ChevronLeft aria-hidden="true" />
            </button>
            <span>{activeTabIndex + 1} / {totalTabs}</span>
            <button type="button" className="adm-act" onClick={onNext} disabled={activeTabIndex === totalTabs - 1} aria-label={t("next")}>
              <ChevronRight aria-hidden="true" />
            </button>
          </span>

          {/*
            What the form is doing beats what it holds, so `busy` outranks
            dirty. A failure does too: "Unsaved changes" is true after a save
            that failed, but it reads as "you have not pressed Save yet" to
            someone who just did.
          */}
          <SaveStatus
            state={busy ? "saving" : saveFailed ? "error" : isDirty ? "dirty" : lastSaved ? "saved" : "idle"}
            savedAt={lastSaved ? lastSaved.getTime() : null}
            labels={{
              idle: t("idle"),
              dirty: t("dirty"),
              saving: working,
              error: autoSavePaused ? t("stopped") : t("failed"),
              savedAgo: (seconds) =>
                seconds < 60
                  ? t("justNow")
                  : seconds < 3600
                    ? t("minutes", { count: Math.floor(seconds / 60) })
                    : t("hours", { count: Math.floor(seconds / 3600) }),
            }}
          />
        </>
      }
    >
      <button type="button" onClick={onCancel} className={BTN_QUIET}>
        {t("cancel")}
      </button>
      <button type="button" onClick={onSaveDraft} disabled={busy} className={BTN_SECONDARY}>
        {t("draft")}
      </button>
      <button type="button" onClick={onSavePublish} disabled={busy} className={BTN_PRIMARY}>
        {busy ? <ButtonBusy label={working} /> : isPublished ? t("save") : t("publish")}
      </button>
    </StickyActionBar>
  );
}
