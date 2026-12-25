"use client";

import { useTranslations } from "next-intl";
import SearchField from "@/components/admin/kit/SearchField";
import Picker from "../../../_components/Picker";
import { useUrlFilters } from "../../../_components/useUrlFilters";

export default function DuplicateFilters({
  strength,
  showAll,
  showResolved,
  filtered,
  count,
}: {
  strength: string;
  showAll: boolean;
  showResolved: boolean;
  filtered: boolean;
  count: string;
}) {
  const t = useTranslations("adminCatalog.duplicates");
  const tu = useTranslations("adminCatalog.ui");
  const { pending, text, setText, set, clear } = useUrlFilters();
  return (
    <div className="cat-toolbar" data-pending={pending || undefined}>
      <div className="cat-tools cat-tools--dups">
        <SearchField value={text} onChange={setText} placeholder={t("search")} />
        <Picker
          name="strength"
          label={t("strength.label")}
          value={strength}
          onChange={(v) => set({ strength: v })}
          options={[
            { value: "", label: t("strength.any") },
            { value: "high", label: t("strength.high") },
            { value: "medium", label: t("strength.medium") },
            { value: "low", label: t("strength.low") },
          ]}
        />
        <label className="cat-check">
          <input
            type="checkbox"
            checked={showAll}
            disabled={strength !== ""}
            onChange={(e) => set({ signals: e.target.checked ? "all" : null })}
          />
          {t("showWeak")}
        </label>
        <label className="cat-check">
          <input type="checkbox" checked={showResolved} onChange={(e) => set({ resolved: e.target.checked ? "1" : null })} />
          {t("showKept")}
        </label>
      </div>
      <p className="cat-count">
        <span role="status">{count}</span>
        {filtered && (
          <button type="button" className="adm-link" onClick={() => clear(["language"])}>
            {tu("clearFilters")}
          </button>
        )}
      </p>
    </div>
  );
}
