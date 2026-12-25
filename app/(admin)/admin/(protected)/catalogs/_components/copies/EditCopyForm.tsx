"use client";

import { useTranslations } from "next-intl";
import type { CopyStatus } from "@/lib/catalog";
import { CopyField, ShelfField, StatusField } from "./fields";
import type { ShelfOption } from "./types";

export type CopyForm = Record<
  | "barcode"
  | "accession_number"
  | "call_number"
  | "shelf_location"
  | "holding_library"
  | "status"
  | "condition"
  | "notes"
  | "copy_number",
  string
>;

/** One saved copy, open for changes in its own row. */
export default function EditCopyForm({
  form,
  setForm,
  onSave,
  onCancel,
  busy,
  statuses,
  statusLocked,
  shelfLocations,
}: {
  form: CopyForm;
  setForm: (form: CopyForm) => void;
  onSave: () => void;
  onCancel: () => void;
  busy: boolean;
  statuses: readonly CopyStatus[];
  /** Koha's circulation decides this copy's status (on loan): shown, not offered. */
  statusLocked: boolean;
  /** A Koha copy: its shelf is chosen from Koha's shelving-location list. */
  shelfLocations: ShelfOption[] | null;
}) {
  const t = useTranslations("adminCatalog.copies");
  const set = (key: keyof CopyForm) => (value: string) => setForm({ ...form, [key]: value });
  return (
    // Not a <form>: the add-book page may place this panel inside one.
    <div className="cat-copy-form">
      <div className="cat-fields">
        <CopyField label={t("field.copyNo")} type="number" min={1} value={form.copy_number} onChange={set("copy_number")} />
        <CopyField label={t("field.barcode")} value={form.barcode} onChange={set("barcode")} placeholder={t("barcodePlaceholder")} />
        <CopyField
          label={t("field.accessionNo")}
          value={form.accession_number}
          onChange={set("accession_number")}
          placeholder={t("accessionPlaceholder")}
        />
        <CopyField label={t("field.callNumber")} value={form.call_number} onChange={set("call_number")} placeholder={t("callNumberPlaceholder")} />
        <ShelfField value={form.shelf_location} onChange={set("shelf_location")} locations={shelfLocations} placeholder={t("shelfPlaceholder")} />
        <CopyField label={t("field.holdingLibrary")} value={form.holding_library} onChange={set("holding_library")} />
        <StatusField
          value={form.status}
          onChange={set("status")}
          disabled={statusLocked}
          statuses={statusLocked ? [form.status as CopyStatus] : statuses}
        />
        <CopyField label={t("field.condition")} value={form.condition} onChange={set("condition")} placeholder={t("conditionPlaceholder")} />
        <CopyField label={t("col.notes")} value={form.notes} onChange={set("notes")} placeholder={t("optional")} wide />
      </div>
      <div className="cat-row-end">
        <button type="button" className="adm-btn" onClick={onCancel}>{t("cancel")}</button>
        <button type="button" className="adm-btn adm-btn--main" disabled={busy} onClick={onSave}>{busy ? t("saving") : t("saveCopy")}</button>
      </div>
    </div>
  );
}
