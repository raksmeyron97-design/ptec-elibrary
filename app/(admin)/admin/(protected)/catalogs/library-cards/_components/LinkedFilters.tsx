"use client";

import { useTranslations } from "next-intl";
import SearchField from "@/components/admin/kit/SearchField";
import Picker from "../../_components/Picker";
import { useUrlFilters } from "../../_components/useUrlFilters";

export default function LinkedFilters({ by, filtered, count }: { by: string; filtered: boolean; count: string }) {
  const t = useTranslations("adminCatalog.cards");
  const tu = useTranslations("adminCatalog.ui");
  const { pending, text, setText, set, clear } = useUrlFilters();
  return (
    <div className="cat-toolbar" data-pending={pending || undefined}>
      <div className="cat-tools cat-tools--cards">
        <SearchField value={text} onChange={setText} placeholder={t("search")} />
        <Picker
          name="by"
          label={t("linkedBy")}
          value={by}
          onChange={(v) => set({ by: v })}
          options={[
            { value: "", label: t("anyone") },
            { value: "me", label: t("me") },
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
