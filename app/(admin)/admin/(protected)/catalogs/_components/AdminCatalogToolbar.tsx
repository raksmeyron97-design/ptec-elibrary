"use client";

import { useTranslations } from "next-intl";
import SearchField from "@/components/admin/kit/SearchField";
import type { CatalogFilters } from "./list-query";
import Picker from "./Picker";
import { useUrlFilters } from "./useUrlFilters";

const SORTS = ["newest", "oldest", "title", "author", "category", "ddc", "available"] as const;

/** Search, the five lists, and how many books they leave. */
export default function AdminCatalogToolbar({
  categories,
  departments,
  filters,
  count,
}: {
  categories: string[];
  departments: string[];
  filters: CatalogFilters;
  /** "24 books", already in the reader's language. */
  count: string;
}) {
  const t = useTranslations("adminCatalog.list");
  const tu = useTranslations("adminCatalog.ui");
  const { pending, text, setText, set, clear } = useUrlFilters();
  const filtered =
    !!(filters.q || filters.cat || filters.dept || filters.status || filters.cover || filters.need) ||
    filters.sort !== "newest";

  return (
    <div className="cat-toolbar" data-pending={pending || undefined}>
      <div className="cat-tools cat-tools--books">
        <SearchField value={text} onChange={setText} placeholder={t("search")} />
        <Picker
          name="cat"
          label={t("filter.category")}
          value={filters.cat}
          onChange={(v) => set({ cat: v })}
          options={[{ value: "", label: t("filter.allCategories") }, ...categories.map((c) => ({ value: c, label: c }))]}
        />
        <Picker
          name="dept"
          label={t("filter.department")}
          value={filters.dept}
          onChange={(v) => set({ dept: v })}
          options={[{ value: "", label: t("filter.allDepartments") }, ...departments.map((d) => ({ value: d, label: d }))]}
        />
        <Picker
          name="sort"
          label={t("sort.label")}
          value={filters.sort}
          onChange={(v) => set({ sort: v === "newest" ? null : v })}
          options={SORTS.map((s) => ({ value: s, label: t(`sort.${s}`) }))}
        />
        <Picker
          name="status"
          label={t("filter.listing")}
          value={filters.status}
          onChange={(v) => set({ status: v })}
          options={[
            { value: "", label: t("filter.allListings") },
            { value: "active", label: t("filter.listed") },
            { value: "deleted", label: t("filter.unlisted") },
          ]}
        />
        <Picker
          name="cover"
          label={t("filter.cover")}
          value={filters.cover}
          onChange={(v) => set({ cover: v })}
          options={[
            { value: "", label: t("filter.anyCover") },
            { value: "has", label: t("filter.hasCover") },
            { value: "missing", label: t("filter.noCover") },
          ]}
        />
      </div>
      <p className="cat-count">
        <span role="status">{count}</span>
        {filtered && (
          <button type="button" className="adm-link" onClick={() => clear()}>
            {tu("clearFilters")}
          </button>
        )}
      </p>
    </div>
  );
}
