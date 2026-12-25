"use client";

import { useTranslations } from "next-intl";
import { BTN_PRIMARY, BTN_QUIET, ButtonBusy } from "@/components/admin/kit/form";
import type { ConflictChoice, ConflictItem } from "@/lib/admin/roles-shared";
import DialogShell from "./DialogShell";
import { PermWord } from "./PermControl";
import { useResourceText } from "./useResourceText";

/** Stable identity for one conflicted cell. */
export function conflictKey(item: { role: string; resource: string }): string {
  return `${item.role}:${item.resource}`;
}

/**
 * Someone else changed these permissions while this editor was working.
 *
 * The save action has always detected that — it re-reads every affected cell
 * and refuses to clobber a value it did not start from. What it could not do
 * was tell the editor what to do next: the workspace showed one amber sentence
 * ("reload to see the latest values") and left the draft sitting there, so the
 * only way forward was to reload and redo the work, including the parts nobody
 * else had touched.
 *
 * Here each conflicted cell is a two-way choice, the untouched changes are kept
 * either way, and "Save again" re-submits against the values the database
 * actually holds — so the second attempt cannot conflict on the same cells.
 */
export default function ConflictDialog({
  open,
  items,
  choices,
  saving,
  onChoose,
  onChooseAll,
  onClose,
  onSaveAgain,
}: {
  open: boolean;
  items: ConflictItem[];
  choices: Record<string, ConflictChoice>;
  saving: boolean;
  onChoose: (key: string, choice: ConflictChoice) => void;
  onChooseAll: (choice: ConflictChoice) => void;
  onClose: () => void;
  onSaveAgain: () => void;
}) {
  const t = useTranslations("adminRoles.conflict");
  const tLevels = useTranslations("adminRoles.levels");
  const tRoles = useTranslations("adminUsers.roles");
  const res = useResourceText();

  return (
    <DialogShell
      open={open}
      title={t("title")}
      subtitle={t("summary", { count: items.length })}
      busy={saving}
      onClose={onClose}
      closeLabel={t("close")}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={saving} className={BTN_QUIET}>
            {t("backToEditing")}
          </button>
          <button type="button" onClick={onSaveAgain} disabled={saving} className={BTN_PRIMARY}>
            {saving ? <ButtonBusy label={t("saving")} /> : t("saveAgain")}
          </button>
        </>
      }
    >
      <div className="af-note af-note--wait">{t("explain")}</div>
      <div className="ppl-count">
        <span>{t("applyToAll")}</span>
        <button type="button" onClick={() => onChooseAll("mine")} className="adm-link">{t("allMine")}</button>
        <button type="button" onClick={() => onChooseAll("theirs")} className="adm-link">{t("allTheirs")}</button>
      </div>

      <ul className="ppl-rows">
        {items.map((item) => {
          const key = conflictKey(item);
          const choice = choices[key] ?? "theirs";
          const option = (value: ConflictChoice, label: string, level: ConflictItem["mine"]) => (
            <label className="af-choice">
              <input type="radio" name={`conflict-${key}`} checked={choice === value} onChange={() => onChoose(key, value)} />
              <span>{label}: <PermWord level={level} /></span>
            </label>
          );
          return (
            <li key={key}>
              <b>{res.label(item.resource)}</b>, {tRoles(item.role)}
              <div
                role="radiogroup"
                aria-label={t("choiceFor", { feature: res.label(item.resource), role: tRoles(item.role) })}
                className="flex flex-wrap gap-x-8"
              >
                {option("mine", t("keepMine"), item.mine)}
                {option("theirs", t("takeTheirs"), item.theirs)}
              </div>
              <div className="adm-meta">{t("startedFrom", { level: tLevels(`${item.was}Short`) })}</div>
            </li>
          );
        })}
      </ul>
    </DialogShell>
  );
}
