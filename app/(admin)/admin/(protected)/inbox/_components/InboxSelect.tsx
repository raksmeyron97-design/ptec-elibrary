"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import SearchableSelect, { type SearchableSelectOption } from "@/components/ui/search/SearchableSelect";

/** The shared dropdown with this page's words, and focus back on its button
 *  after a choice. */
export default function InboxSelect({
  id,
  name,
  label,
  options,
  value,
  onChange,
  placeholder,
  disabled,
  appearance = "text",
}: {
  id?: string;
  name: string;
  label: string;
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  appearance?: "text" | "field";
}) {
  const t = useTranslations("adminInbox.select");
  const button = useRef<HTMLButtonElement>(null);
  const chosen = options.find((option) => option.value === value)?.label ?? placeholder;
  return (
    <SearchableSelect
      ref={button}
      id={id}
      name={name}
      options={options}
      value={value}
      onChange={(next) => {
        button.current?.focus();
        if (next !== value) onChange(next);
      }}
      placeholder={placeholder}
      disabled={disabled}
      ariaLabel={chosen ? `${label}: ${chosen}` : label}
      searchLabel={t("searchIn", { name: label })}
      searchPlaceholder={t("search")}
      noResultsText={t("none")}
      chevron="down"
      appearance={appearance}
    />
  );
}
