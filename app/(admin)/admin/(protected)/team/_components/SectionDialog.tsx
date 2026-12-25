"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import DialogShell from "@/components/admin/roles/DialogShell";
import { BTN_PRIMARY, BTN_QUIET, ButtonBusy, Field } from "@/components/admin/kit/form";

export type SectionTexts = {
  name_km: string;
  name_en: string;
  description_km: string | null;
  description_en: string | null;
  layout_variant?: "leadership" | "grid";
};

/** Add or edit a section: of the team, or of the committee (which has a layout). */
export default function SectionDialog({
  initial,
  withLayout = false,
  busy,
  error,
  onClose,
  onSave,
}: {
  initial?: SectionTexts;
  withLayout?: boolean;
  busy: boolean;
  error?: string | null;
  onClose: () => void;
  onSave: (data: FormData) => void;
}) {
  const t = useTranslations("adminTeam");
  const formId = useId();
  const [layout, setLayout] = useState(initial?.layout_variant ?? "grid");
  return (
    <DialogShell
      open
      title={initial ? t("section.editTitle") : t("section.addTitle")}
      busy={busy}
      onClose={onClose}
      closeLabel={t("close")}
      footer={
        <>
          <button type="button" className={BTN_QUIET} onClick={onClose} disabled={busy}>{t("cancel")}</button>
          <button type="submit" form={formId} className={BTN_PRIMARY} disabled={busy}>
            {busy ? <ButtonBusy label={t("saving")} /> : t("section.save")}
          </button>
        </>
      }
    >
      <form
        id={formId}
        className="af-fields"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(new FormData(e.currentTarget));
        }}
      >
        {error && <div role="alert" className="af-note af-note--bad">{error}</div>}
        <Field label={t("section.nameKm")} required>
          {(p) => <input {...p} name="name_km" lang="km" defaultValue={initial?.name_km ?? ""} />}
        </Field>
        <Field label={t("section.nameEn")} required>
          {(p) => <input {...p} name="name_en" defaultValue={initial?.name_en ?? ""} />}
        </Field>
        <Field label={t("section.aboutKm")}>
          {(p) => <input {...p} name="description_km" lang="km" defaultValue={initial?.description_km ?? ""} />}
        </Field>
        <Field label={t("section.aboutEn")} hint={t("section.aboutHint")}>
          {(p) => <input {...p} name="description_en" defaultValue={initial?.description_en ?? ""} />}
        </Field>
        {withLayout && (
          <fieldset>
            <legend className="af-label">{t("section.layout")}</legend>
            {(["grid", "leadership"] as const).map((key) => (
              <label key={key} className="af-choice">
                <input type="radio" name="layout_variant" value={key} checked={layout === key} onChange={() => setLayout(key)} />
                <span>
                  <b>{t(`section.layouts.${key}`)}</b>
                  <small>{t(`section.layouts.${key}Hint`)}</small>
                </span>
              </label>
            ))}
          </fieldset>
        )}
      </form>
    </DialogShell>
  );
}
