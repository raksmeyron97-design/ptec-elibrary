"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import type { CopyStatus } from "@/lib/catalog";
import Picker from "../Picker";
import type { ShelfOption } from "./types";

/** A labelled text or number field. */
export function CopyField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  min,
  max,
  wide,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: "text" | "number";
  min?: number;
  max?: number;
  wide?: boolean;
}) {
  const id = useId();
  return (
    <div className={wide ? "cat-field cat-field--wide" : "cat-field"}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type={type}
        min={min}
        max={max}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/**
 * A shelf field. For a Koha copy (`locations` given) it is a choice from Koha's
 * own shelving-location list and its value is the Koha CODE: Koha has no
 * free-text shelf field, and a free-text location would be blanked by Koha's
 * item editor. Otherwise it is the e-Library's free text.
 */
export function ShelfField({
  value,
  onChange,
  locations,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  locations: ShelfOption[] | null;
  placeholder?: string;
}) {
  const t = useTranslations("adminCatalog.copies");
  const tk = useTranslations("adminCatalog.koha");
  const label = t("field.shelfLocation");
  if (!locations) return <CopyField label={label} value={value} onChange={onChange} placeholder={placeholder} />;
  return (
    <div className="cat-field">
      <span aria-hidden="true">{label}</span>
      <Picker
        name="shelf"
        label={label}
        value={value}
        onChange={onChange}
        options={[{ value: "", label: tk("noShelf") }, ...locations.map((l) => ({ value: l.code, label: l.label }))]}
      />
    </div>
  );
}

export function StatusField({
  value,
  onChange,
  statuses,
  disabled,
}: {
  value: string;
  onChange: (value: CopyStatus) => void;
  statuses: readonly CopyStatus[];
  disabled?: boolean;
}) {
  const t = useTranslations("adminCatalog.copies");
  const label = t("field.status");
  return (
    <div className="cat-field">
      <span aria-hidden="true">{label}</span>
      <Picker
        name="status"
        label={label}
        value={value}
        disabled={disabled}
        onChange={(v) => onChange(v as CopyStatus)}
        options={statuses.map((s) => ({ value: s, label: t(`status.${s}`) }))}
      />
    </div>
  );
}
