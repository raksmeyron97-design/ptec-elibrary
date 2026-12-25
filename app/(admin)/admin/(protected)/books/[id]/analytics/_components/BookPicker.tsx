"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import SearchableSelect, { type SearchableSelectOption } from "@/components/ui/search/SearchableSelect";
import { analyticsHref } from "./href";

export default function BookPicker({ current, options }: { current: string; options: SearchableSelectOption[] }) {
  const t = useTranslations("adminBookAnalytics.picker");
  const router = useRouter();
  const [picked, setPicked] = useState(current);
  const [loading, go] = useTransition();

  return (
    <div className="cma-pick" aria-busy={loading}>
      <label htmlFor="analytics-book">{t("label")}</label>
      <SearchableSelect
        id="analytics-book"
        name="book"
        chevron="down"
        options={options}
        // While the next page loads, show the choice and not the old book.
        value={loading ? picked : current}
        onChange={(id) => {
          if (id === current) return;
          setPicked(id);
          go(() => router.push(analyticsHref(id)));
        }}
        searchPlaceholder={t("search")}
        searchLabel={t("searchLabel")}
        noResultsText={t("none")}
      />
    </div>
  );
}
