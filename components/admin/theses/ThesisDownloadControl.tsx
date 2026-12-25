"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Lock, LockOpen } from "lucide-react";
import Popup from "@/components/admin/content/Popup";
import { useToast } from "@/components/admin/kit";
import { setThesisDownloadOverride } from "@/app/actions/theses";
import { effectiveThesisDownloadPolicy, type ThesisListRow } from "@/lib/admin/theses-shared";

type Override = ThesisListRow["downloadOverride"];

/**
 * Whether readers can download the file, and why: by the automatic rule (the
 * ten most-read theses are blocked) or because a person decided. For someone
 * who may edit it opens the three choices. The server decides who gets the
 * file; this only writes the choice and mirrors its rule.
 */
export default function ThesisDownloadControl({ thesis, canEdit }: { thesis: ThesisListRow; canEdit: boolean }) {
  const t = useTranslations("adminTheses.downloadPolicy");
  const toast = useToast();
  // What was chosen, with the stored value it was chosen over: once the page
  // refreshes and that value has changed, the server's answer wins.
  const [chosen, setChosen] = useState<{ base: Override; value: Override } | null>(null);
  const override = chosen?.base === thesis.downloadOverride ? chosen.value : thesis.downloadOverride;
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const effective = effectiveThesisDownloadPolicy({ ...thesis, downloadOverride: override });
  const allowed = effective.policy === "allowed";
  const automatic = effectiveThesisDownloadPolicy({ ...thesis, downloadOverride: "inherit" }).policy;
  const why =
    override === "allow" ? t("adminAllow") : override === "block" ? t("adminBlock") : effective.isTopTen && thesis.rank != null ? t("topTen", { rank: thesis.rank }) : null;

  async function choose(next: Override) {
    setOpen(false);
    if (next === override) return;
    setChosen({ base: thesis.downloadOverride, value: next });
    setSaving(true);
    try {
      const res = await setThesisDownloadOverride(thesis.id, next);
      if (!res?.success) throw new Error(res?.error ?? t("saveFailed"));
      toast.success(t("saved"));
    } catch (err) {
      setChosen(null);
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  const word = (
    <>
      {allowed ? <LockOpen aria-hidden="true" /> : <Lock aria-hidden="true" />}
      {allowed ? t("dlAllowed") : t("dlBlocked")}
    </>
  );
  const options = [
    { value: "inherit", label: t("automatic"), hint: t("automaticHint", { policy: automatic === "allowed" ? t("allowed") : t("blocked") }) },
    { value: "allow", label: t("adminAllow"), hint: t("allowHint") },
    { value: "block", label: t("adminBlock"), hint: t("blockHint") },
  ] as const;

  return (
    <>
      {canEdit ? (
        <button
          type="button"
          className="adm-link ct-access ct-stack"
          disabled={saving}
          aria-haspopup="dialog"
          aria-label={`${allowed ? t("dlAllowed") : t("dlBlocked")}. ${t("changeAria", { title: thesis.title })}`}
          onClick={() => setOpen(true)}
        >
          {word}
        </button>
      ) : (
        <span className="adm-link ct-access ct-stack">{word}</span>
      )}
      {why && <span className="ct-stack adm-meta">{why}</span>}
      <Popup open={open} onClose={() => setOpen(false)} title={t("title")} size="s">
        <p className="adm-title">{thesis.title}</p>
        <ul className="ct-choices">
          {options.map((option) => (
            <li key={option.value}>
              <button type="button" aria-pressed={override === option.value} data-autofocus={override === option.value || undefined} onClick={() => choose(option.value)}>
                <Check aria-hidden="true" />
                <span>
                  <b>{option.label}</b>
                  <span className="adm-meta">{option.hint}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Popup>
    </>
  );
}
