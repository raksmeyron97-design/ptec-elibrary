"use client";

import { useTranslations } from "next-intl";
import { LayoutGrid, List, RefreshCw } from "lucide-react";
import { SearchField } from "@/components/admin/kit";
import SearchableSelect from "@/components/ui/search/SearchableSelect";

export type SortBy = "name" | "size" | "modified";
export type SortOrder = "asc" | "desc";

/** The extensions this library actually stores. */
export const FILTERABLE_EXTENSIONS = ["pdf", "jpg", "jpeg", "png", "webp", "docx", "xlsx", "csv"] as const;

export interface StorageFilters {
  q: string;
  extension: string;
  uploadedBy: string;
  sortBy: SortBy;
  order: SortOrder;
}

/** The search box and the three dropdowns over the files. */
export default function StorageToolbar({
  filters,
  uploaders,
  onChange,
}: {
  filters: StorageFilters;
  /** People who uploaded a file seen so far. */
  uploaders: { value: string; label: string }[];
  onChange: (next: Partial<StorageFilters>) => void;
}) {
  const t = useTranslations("adminStorage.toolbar");
  const tExt = useTranslations("adminStorage.extensions");
  const texts = { searchPlaceholder: t("find"), noResultsText: t("findNone"), chevron: "down" as const, name: "" };

  return (
    <div className="ains-tools" style={{ "--ains-picks": 3 } as React.CSSProperties}>
      <SearchField value={filters.q} onChange={(q) => onChange({ q })} placeholder={t("searchPlaceholder")} />
      <SearchableSelect
        {...texts}
        ariaLabel={t("fileType")}
        searchLabel={`${t("find")}: ${t("fileType")}`}
        value={filters.extension}
        onChange={(extension) => onChange({ extension })}
        options={[
          { value: "", label: t("allTypes") },
          ...FILTERABLE_EXTENSIONS.map((ext) => ({ value: ext, label: `${tExt(ext)}${ext === "jpeg" ? " (.jpeg)" : ""}` })),
        ]}
      />
      <SearchableSelect
        {...texts}
        ariaLabel={t("filterUploadedBy")}
        searchLabel={`${t("find")}: ${t("filterUploadedBy")}`}
        value={filters.uploadedBy}
        onChange={(uploadedBy) => onChange({ uploadedBy })}
        options={[{ value: "", label: t("anyone") }, ...uploaders]}
      />
      <SearchableSelect
        {...texts}
        ariaLabel={t("sortBy")}
        searchLabel={`${t("find")}: ${t("sortBy")}`}
        value={`${filters.sortBy}.${filters.order}`}
        onChange={(value) => {
          const [sortBy, order] = value.split(".") as [SortBy, SortOrder];
          onChange({ sortBy, order });
        }}
        options={[
          { value: "modified.desc", label: t("sortNewestFirst") },
          { value: "modified.asc", label: t("sortOldestFirst") },
          { value: "name.asc", label: t("orderNameAsc") },
          { value: "name.desc", label: t("orderNameDesc") },
          { value: "size.desc", label: t("orderSizeDesc") },
          { value: "size.asc", label: t("orderSizeAsc") },
        ]}
      />
    </div>
  );
}

/** Rows or pictures, and a fresh count. */
export function ViewSwitch({
  mode,
  onMode,
  refreshing,
  onRefresh,
}: {
  mode: "list" | "grid";
  onMode: (mode: "list" | "grid") => void;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const t = useTranslations("adminStorage.toolbar");
  return (
    <div className="asys-switch">
      <button type="button" className="adm-act" onClick={onRefresh} disabled={refreshing} aria-label={t("refresh")} title={t("refresh")}>
        <RefreshCw aria-hidden="true" className={refreshing ? "motion-safe:animate-spin" : undefined} />
      </button>
      <button type="button" className="adm-act" aria-pressed={mode === "list"} onClick={() => onMode("list")} aria-label={t("viewList")} title={t("viewList")}>
        <List aria-hidden="true" />
      </button>
      <button type="button" className="adm-act" aria-pressed={mode === "grid"} onClick={() => onMode("grid")} aria-label={t("viewGrid")} title={t("viewGrid")}>
        <LayoutGrid aria-hidden="true" />
      </button>
    </div>
  );
}
