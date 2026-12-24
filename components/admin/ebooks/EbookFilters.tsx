"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import EbookMoreFilters from "@/components/admin/ebooks/EbookMoreFilters";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import { EBOOK_SORT_OPTIONS, EBOOK_STATUSES, type EbookOption } from "@/lib/admin/ebooks-shared";
import { withUpdatedParams } from "@/lib/admin/ebooks-url";

export type EbookFiltersValue = {
  status: string;
  dept: string;
  category: string;
  year: string;
  language: string;
  fileStatus: string;
  coverStatus: string;
  quality: string;
  verification: string;
  featured: string;
  sort: string;
};

export type EbookFilterOptions = {
  departments: EbookOption[];
  categories: EbookOption[];
  languages: EbookOption[];
  years: EbookOption[];
};

export const isSet = (value: string) => Boolean(value) && value !== "all";

/** Status, department and sort, which apply at once, then "More filters". */
export default function EbookFilters({ value, options }: { value: EbookFiltersValue; options: EbookFilterOptions }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("adminEbooks.filters");
  const tStatus = useTranslations("adminEbooks.status");
  const tSort = useTranslations("adminEbooks.sort");

  const setParam = (key: string, next: string) =>
    router.push(withUpdatedParams(searchParams, { [key]: next === "all" ? null : next }), { scroll: false });
  const words = { searchPlaceholder: t("findOption"), searchLabel: t("findOption"), noResultsText: t("noOption") };

  return (
    <>
      <div className="ebk-pick">
        <SearchableSelect
          {...words}
          name="status-filter"
          ariaLabel={t("byStatus")}
          chevron="down"
          menuClassName="ebk-pick-menu"
          value={value.status || "all"}
          onChange={(next) => setParam("status", next)}
          options={[{ value: "all", label: t("allStatuses") }, ...EBOOK_STATUSES.map((s) => ({ value: s, label: tStatus(s) }))]}
        />
      </div>
      <div className="ebk-pick ebk-pick--wide">
        <SearchableSelect
          {...words}
          name="department-filter"
          ariaLabel={t("byDepartment")}
          chevron="down"
          menuClassName="ebk-pick-menu"
          value={value.dept || "all"}
          onChange={(next) => setParam("dept", next)}
          options={[{ value: "all", label: t("allDepartments") }, ...options.departments]}
        />
      </div>
      <div className="ebk-pick ebk-pick--wide">
        <SearchableSelect
          {...words}
          name="sort-filter"
          ariaLabel={t("sortEbooks")}
          chevron="down"
          menuClassName="ebk-pick-menu"
          value={value.sort || "newest"}
          onChange={(next) => setParam("sort", next)}
          options={EBOOK_SORT_OPTIONS.map((s) => ({ value: s, label: tSort(s) }))}
        />
      </div>
      <EbookMoreFilters value={value} options={options} />
    </>
  );
}
