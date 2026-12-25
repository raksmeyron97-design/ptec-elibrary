"use client";

// The tools above the list. Every control writes to the URL and nothing else,
// so a shared link and the back button reproduce the exact screen. There is no
// "event type" dropdown: the tabs already choose it, with counts.

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Search, X } from "lucide-react";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import { RESOURCE_TYPES, type EventStatus, type ResourceType } from "@/lib/admin/activity-log-shared";

/** What a reader can actually generate content events for. */
const FILTERABLE: ResourceType[] = RESOURCE_TYPES.filter((r) => r !== "account" && r !== "system");
const STATUSES: EventStatus[] = ["authorized", "success", "denied", "failed"];

export type FilterChip = { key: string; label: string; clear: Record<string, string | null> };

export default function LogsFilters({
  resourceType, status, search, chips, onParams, onClearAll, onSearchInput, pending,
}: {
  resourceType: ResourceType | "all";
  status: EventStatus | "all";
  search: string;
  chips: FilterChip[];
  onParams: (updates: Record<string, string | null>) => void;
  onClearAll: () => void;
  onSearchInput: (value: string) => void;
  pending: boolean;
}) {
  const t = useTranslations("adminLogs");
  const pick = (param: string, label: string, value: string, options: { value: string; label: string }[]) => (
    <SearchableSelect
      name=""
      chevron="down"
      ariaLabel={label}
      options={options}
      value={value}
      onChange={(next) => onParams({ [param]: next })}
      searchPlaceholder={t("filters.find")}
      searchLabel={`${t("filters.find")}: ${label}`}
      noResultsText={t("filters.nothing")}
    />
  );
  // A type that has no option of its own (chosen from "Resource activity")
  // still has to be named by the dropdown.
  const types = resourceType === "all" || FILTERABLE.includes(resourceType) ? FILTERABLE : [...FILTERABLE, resourceType];

  return (
    <>
      <div className="ains-tools" style={{ "--ains-picks": 2 } as React.CSSProperties}>
        <SearchBox value={search} onInput={onSearchInput} />
        {pick("resource", t("filters.resourceType"), resourceType, [
          { value: "all", label: t("filters.allResources") },
          ...types.map((value) => ({ value, label: t(`resource.${value}`) })),
        ])}
        {pick("status", t("filters.status"), status, [
          { value: "all", label: t("filters.allStatuses") },
          ...STATUSES.map((value) => ({ value, label: t(`status.${value}`) })),
        ])}
      </div>
      <p id="logs-search-hint" className="sr-only">{t("filters.searchHint")}</p>
      {chips.length > 0 && (
        <div className="ains-status slog-chips">
          <span aria-live="polite">{t("filters.activeCount", { count: chips.length })}</span>
          {chips.map((chip) => (
            <button key={chip.key} type="button" className="adm-link" onClick={() => onParams(chip.clear)} aria-label={t("filters.remove", { label: chip.label })}>
              {chip.label}
              <X aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="adm-link" onClick={onClearAll} disabled={pending}>{t("filters.clearAll")}</button>
        </div>
      )}
    </>
  );
}

/**
 * Typing stays local, because a slow navigation must never take a character
 * back from under the typist; the URL is still the authority. Whenever it says
 * something this box did not send (a removed chip, Back, a shared link), the
 * box follows it.
 */
function SearchBox({ value, onInput }: { value: string; onInput: (value: string) => void }) {
  const t = useTranslations("adminLogs.filters");
  const [text, setText] = useState(value);
  const typed = useRef(value);

  useEffect(() => {
    if (value !== typed.current) {
      typed.current = value;
      setText(value);
    }
  }, [value]);

  return (
    <div className="adm-find">
      <Search aria-hidden="true" />
      <input
        type="search"
        value={text}
        onChange={(event) => {
          typed.current = event.target.value;
          setText(event.target.value);
          onInput(event.target.value);
        }}
        placeholder={t("searchPlaceholder")}
        aria-label={t("search")}
        aria-describedby="logs-search-hint"
      />
    </div>
  );
}
