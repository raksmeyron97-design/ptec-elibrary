"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { BTN_SECONDARY } from "@/components/admin/kit/form/styles";
import type { AppRole } from "@/lib/types/roles";
import { isLockedRole, type BulkIntent } from "@/lib/admin/roles-shared";

/**
 * Whole-role bulk operations, in one menu beside the pane's save cluster.
 *
 * These exist because the three most common edits on this page were each
 * a click per feature: "give this role the same access as that one", "put it
 * back to what shipped", "take everything away". That is slow, and every click
 * is a chance to leave a role half-changed.
 *
 * Nothing here writes anything on its own: the menu only reports an intent, and
 * the workspace answers it with a confirmation naming how many of the role's
 * permissions would actually move.
 * Even then it lands in the draft, so it still has to clear Review & save.
 */
export default function RoleActionsMenu({
  role,
  allRoles,
  onIntent,
}: {
  role: AppRole;
  allRoles: AppRole[];
  /** Reported, not applied — the workspace confirms before touching the draft. */
  onIntent: (intent: BulkIntent) => void;
}) {
  const t = useTranslations("adminRoles.bulk");
  const tRoles = useTranslations("adminUsers.roles");
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      wrapRef.current?.querySelector("button")?.focus();
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const sources = allRoles.filter((r) => r !== role);
  const pick = (intent: BulkIntent) => () => {
    // The dialog this opens gives the focus back to the menu's button.
    wrapRef.current?.querySelector("button")?.focus();
    onIntent(intent);
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className="adm-menu">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu" className={BTN_SECONDARY}>
        {t("menu")}
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label={t("menu")} className="adm-pop ppl-pop">
          <div className="ppl-pop-note">{t("copyFrom")}</div>
          {sources.map((source) => (
            <button key={source} type="button" role="menuitem" onClick={pick({ kind: "copy", source })} className="adm-pop-row">
              {tRoles(source)}
              {isLockedRole(source) && <span className="ppl-quiet">({t("fullAccess")})</span>}
            </button>
          ))}
          <div className="adm-pop-apart">
            <button type="button" role="menuitem" onClick={pick({ kind: "defaults" })} className="adm-pop-row">
              {t("resetDefaults")}
            </button>
            <button type="button" role="menuitem" onClick={pick({ kind: "clear" })} className="adm-pop-row ppl-danger">
              {t("clearAll")}
            </button>
          </div>
          <div className="ppl-pop-note adm-pop-apart">{t("draftOnly")}</div>
        </div>
      )}
    </div>
  );
}
