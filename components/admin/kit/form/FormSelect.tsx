"use client";

import { useTranslations } from "next-intl";
import SearchableSelect, { type SearchableSelectOption } from "@/components/ui/search/SearchableSelect";
import Field from "./Field";
import "./styles";

/**
 * A dropdown field: the searchable list with a label, a hint and an error, and
 * its own words in the viewer's language.
 *
 * Give `value` to control it, or `defaultValue` to leave it to the form. Either
 * way the choice is posted under `name`; pass `name=""` for a choice the form
 * must not post. A pick fires no input event, so a form that tracks changes
 * through `onFormChange` has to listen to `onChange` here.
 */
export default function FormSelect({
  name,
  label,
  options,
  value,
  defaultValue,
  onChange,
  required,
  disabled,
  hint,
  error,
  placeholder,
  htmlFor,
  className,
}: {
  name: string;
  label: string;
  options: string[] | SearchableSelectOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  hint?: React.ReactNode;
  error?: string;
  placeholder?: string;
  /** Fixes the control's id. */
  htmlFor?: string;
  className?: string;
}) {
  const t = useTranslations("adminForm.select");
  return (
    <Field label={label} required={required} hint={hint} error={error} htmlFor={htmlFor} className={className}>
      {(p) => (
        /* focusFirstInvalid() finds the wrapper and focuses the button in it. */
        <div data-invalid={error ? "true" : undefined} className="af-select">
          <SearchableSelect
            id={p.id}
            name={name}
            options={options}
            {...(value !== undefined ? { value } : { defaultValue })}
            onChange={onChange}
            required={required}
            disabled={disabled}
            ariaLabel={label}
            chevron="down"
            placeholder={placeholder ?? t("placeholder")}
            searchPlaceholder={t("search")}
            searchLabel={t("searchIn", { name: label })}
            noResultsText={t("noResults")}
          />
        </div>
      )}
    </Field>
  );
}
