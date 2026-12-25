"use client";

import { useTranslations } from "next-intl";
import SearchableSelect, { type SearchableSelectOption } from "@/components/ui/search/SearchableSelect";

/** A dropdown in the tools above a list. The label is for screen readers. */
export default function Pick({
  name,
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchableSelectOption[];
  disabled?: boolean;
}) {
  const t = useTranslations("adminForm.select");
  return (
    <div className="ct-pick">
      <SearchableSelect
        name={name}
        ariaLabel={label}
        chevron="down"
        menuClassName="ct-pick-menu"
        searchPlaceholder={t("search")}
        searchLabel={t("searchIn", { name: label })}
        noResultsText={t("noResults")}
        value={value}
        onChange={onChange}
        options={options}
        disabled={disabled}
      />
    </div>
  );
}
