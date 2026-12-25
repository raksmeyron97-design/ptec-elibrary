"use client";

import { useTranslations } from "next-intl";
import type { ImportOptions, ValidationSummary } from "@/lib/catalog-import";

const STRATEGIES = [
  ["skip", "dup.skip"],
  ["update", "dup.fill"],
  ["create", "dup.separate"],
] as const;
const SWITCHES = [
  ["includeWarnings", "importWarnings"],
  ["defaultOneCopy", "createOneCopy"],
  ["strictReferenceValues", "strictMode"],
] as const;
const NAMES_SHOWN = 6;

export default function ImportChoices({
  options,
  summary,
  onChange,
}: {
  options: ImportOptions;
  summary: ValidationSummary;
  onChange: (options: ImportOptions) => void;
}) {
  const t = useTranslations("adminCatalog.import.validate");
  const added = (names: string[]) => names.slice(0, NAMES_SHOWN).join(", ") + (names.length > NAMES_SHOWN ? "…" : "");
  return (
    <div className="cat-choices">
      <fieldset>
        <legend>{t("duplicatesHeading")}</legend>
        {STRATEGIES.map(([value, label]) => (
          <label key={value} className="cat-check">
            <input
              type="radio"
              name="dup-strategy"
              checked={options.duplicateStrategy === value}
              onChange={() => onChange({ ...options, duplicateStrategy: value })}
            />
            {t(label)}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>{t("rowsRefHeading")}</legend>
        {SWITCHES.map(([key, label]) => (
          <label key={key} className="cat-check">
            <input type="checkbox" checked={options[key]} onChange={(e) => onChange({ ...options, [key]: e.target.checked })} />
            {t(label)}
          </label>
        ))}
        {summary.newCategories.length > 0 && (
          <p className="cat-hint adm-word--wait">{t("newCategories", { names: added(summary.newCategories) })}</p>
        )}
        {summary.newDepartments.length > 0 && (
          <p className="cat-hint adm-word--wait">{t("newDepartments", { names: added(summary.newDepartments) })}</p>
        )}
      </fieldset>
    </div>
  );
}
