"use client";

import { useTranslations } from "next-intl";
import type { AppRole } from "@/lib/types/roles";
import { BTN_PRIMARY, BTN_QUIET, ButtonBusy, StickyActionBar } from "@/components/admin/kit/form";

export type SaveState = "idle" | "saving" | "success" | "error" | "conflict";

/**
 * The save bar while editing. No button here writes permissions: the main one
 * opens the review, and the write happens from there, because on this page a
 * wrong click grants or removes access without a trace on the screen.
 */
export default function EditActionBar({
  changeCount,
  perRole,
  roleLabel,
  saveState,
  message,
  onReview,
  onDiscard,
}: {
  changeCount: number;
  /** Per-role breakdown, so "12 changes" never hides which roles moved. */
  perRole: { role: AppRole; count: number }[];
  roleLabel: (role: AppRole) => string;
  saveState: SaveState;
  message: string | null;
  onReview: () => void;
  onDiscard: () => void;
}) {
  const t = useTranslations("adminRoles.actionBar");
  const saving = saveState === "saving";

  const outcome = {
    idle: null,
    saving: { text: t("saving"), className: "" },
    success: { text: message ?? t("allSaved"), className: "adm-word adm-word--ok" },
    error: { text: message ?? t("couldNotSave"), className: "adm-word adm-word--bad" },
    conflict: { text: message ?? t("conflictShort"), className: "adm-word adm-word--wait" },
  }[saveState];

  return (
    <StickyActionBar
      status={
        <div className="ppl-who-line" aria-live="polite">
          <span className={changeCount > 0 ? "adm-word adm-word--wait" : undefined}>
            {changeCount > 0 ? t("unsaved", { count: changeCount }) : t("noChanges")}
          </span>
          {perRole.map(({ role, count }) => (
            <span key={role}>
              {roleLabel(role)}: {count}
            </span>
          ))}
          {outcome && <span className={outcome.className} style={{ whiteSpace: "normal" }}>{outcome.text}</span>}
        </div>
      }
    >
      <button type="button" onClick={onDiscard} disabled={saving} className={BTN_QUIET}>
        {changeCount > 0 ? t("discard") : t("exitEditing")}
      </button>
      <button type="button" onClick={onReview} disabled={changeCount === 0 || saving} className={BTN_PRIMARY}>
        {saving ? <ButtonBusy label={t("savingShort")} /> : t("reviewAndSave")}
      </button>
    </StickyActionBar>
  );
}
