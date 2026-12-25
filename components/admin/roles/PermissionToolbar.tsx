"use client";

import { useTranslations } from "next-intl";
import { SearchField } from "@/components/admin/kit";
import { Pick } from "@/components/admin/users/parts";
import { PERMISSION_GROUPS } from "@/lib/admin/roles-shared";

/** Search and filters over the features, and one line on what is shown. */
export default function PermissionToolbar({
  query,
  onQuery,
  category,
  onCategory,
  onlyLabel,
  only,
  onOnly,
  allExpanded,
  onToggleExpand,
  onReset,
  hasActiveFilters,
  matchCount,
  totalCount,
}: {
  query: string;
  onQuery: (v: string) => void;
  category: string;
  onCategory: (v: string) => void;
  /** The tick box means something else on each view; this is its text. */
  onlyLabel: string;
  only: boolean;
  onOnly: (v: boolean) => void;
  allExpanded: boolean;
  onToggleExpand: () => void;
  onReset: () => void;
  hasActiveFilters: boolean;
  /** Features currently on screen, and the size of the whole catalogue. */
  matchCount: number;
  totalCount: number;
}) {
  const t = useTranslations("adminRoles.toolbar");
  const tGroups = useTranslations("adminRoles.groups");

  return (
    <>
      <div className="ppl-tools role-tools">
        <SearchField value={query} onChange={onQuery} placeholder={t("searchLabel")} />
        <Pick
          name="permission-category"
          label={t("category")}
          value={category}
          onChange={onCategory}
          options={[
            { value: "all", label: t("allCategories") },
            ...PERMISSION_GROUPS.map((g) => ({ value: g.id, label: tGroups(g.id) })),
          ]}
        />
        <label className="ppl-check">
          <input type="checkbox" checked={only} onChange={(e) => onOnly(e.target.checked)} />
          <span>{onlyLabel}</span>
        </label>
      </div>
      <div className="ppl-count">
        <span role="status">{t("showing", { shown: matchCount, total: totalCount })}</span>
        <button type="button" className="adm-link" onClick={onToggleExpand}>
          {allExpanded ? t("collapse") : t("expand")}
        </button>
        {hasActiveFilters && (
          <button type="button" className="adm-link" onClick={onReset}>
            {t("reset")}
          </button>
        )}
      </div>
    </>
  );
}
