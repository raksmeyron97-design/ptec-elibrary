"use client";

import { useTranslations } from "next-intl";
import SearchableSelect, { type SearchableSelectOption } from "@/components/ui/search/SearchableSelect";

/** The shared searchable list, with this section's words and size. */
export default function Picker({
  id,
  name,
  label,
  value,
  options,
  onChange,
  disabled,
  placement,
}: {
  id?: string;
  name: string;
  /** The accessible name of the button. Leave it out when a <label> points at `id`. */
  label: string;
  value: string;
  options: SearchableSelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  placement?: "auto" | "top" | "bottom";
}) {
  const t = useTranslations("adminCatalog.ui");
  const now = options.find((o) => o.value === value)?.label;
  return (
    <div className="cat-pick">
      <SearchableSelect
        id={id}
        name={name}
        value={value}
        options={options}
        onChange={onChange}
        disabled={disabled}
        placement={placement}
        chevron="down"
        ariaLabel={now ? `${label}: ${now}` : label}
        searchPlaceholder={t("search")}
        searchLabel={`${t("search")}: ${label}`}
        noResultsText={t("noOptions")}
        menuClassName="cat-pick-menu"
      />
    </div>
  );
}
