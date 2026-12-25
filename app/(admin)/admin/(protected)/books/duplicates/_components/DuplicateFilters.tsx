"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useUrlSearch } from "@/components/admin/ebooks/useUrlSearch";
import { SearchField } from "@/components/admin/kit";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import { DUPLICATE_SORTS, SIGNAL_DISPLAY_ORDER, type DuplicateSort } from "@/lib/admin/duplicate-review";
import type { DuplicateConfidence, DuplicateSignal } from "@/lib/admin/duplicates";

/**
 * Search, signal and sort for the duplicate queue. Everything is in the
 * address, so a narrowed queue can be sent to a colleague and is still there
 * after a book is retired and the page reloads.
 */
export default function DuplicateFilters({
  basePath,
  search,
  confidence,
  signal,
  sort,
  shown,
  total,
  booksAffected,
}: {
  basePath: string;
  search: string;
  confidence: DuplicateConfidence | "all";
  signal: DuplicateSignal | "all";
  sort: DuplicateSort;
  /** Groups after filtering, and all of them. */
  shown: number;
  total: number;
  booksAffected: number;
}) {
  const t = useTranslations("adminDuplicates");
  const tFilters = useTranslations("adminEbooks.filters");
  const router = useRouter();
  const params = useSearchParams();

  const go = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (!value || value === "all") next.delete(key);
    else next.set(key, value);
    // A narrower filter can leave the page number past the end.
    next.delete("page");
    router.push(next.size > 0 ? `${basePath}?${next}` : basePath, { scroll: false });
  };
  const [query, setQuery] = useUrlSearch(search, (q) => go("q", q));

  const hasFilters = Boolean(search) || confidence !== "all" || signal !== "all" || sort !== "confidence";
  const words = {
    searchPlaceholder: tFilters("findOption"),
    searchLabel: tFilters("findOption"),
    noResultsText: tFilters("noOption"),
  };

  return (
    <section aria-label={t("filters.aria")}>
      <div className="adm-tools ebk-tools" role="search">
        <SearchField value={query} onChange={setQuery} placeholder={t("filters.searchPlaceholder")} />
        <div className="ebk-pick ebk-pick--wide">
          <SearchableSelect
            {...words}
            name="duplicate-signal"
            ariaLabel={t("filters.signal")}
            chevron="down"
            menuClassName="ebk-pick-menu"
            value={signal}
            onChange={(value) => go("signal", value)}
            options={[
              { value: "all", label: t("filters.signalAll") },
              ...SIGNAL_DISPLAY_ORDER.map((option) => ({ value: option, label: t(`signals.${option}`) })),
            ]}
          />
        </div>
        <div className="ebk-pick ebk-pick--wide">
          <SearchableSelect
            {...words}
            name="duplicate-sort"
            ariaLabel={t("filters.sort")}
            chevron="down"
            menuClassName="ebk-pick-menu"
            value={sort}
            onChange={(value) => go("sort", value)}
            options={DUPLICATE_SORTS.map((option) => ({ value: option, label: t(`sort.${option}`) }))}
          />
        </div>
      </div>
      <div className="ebk-showing">
        <p role="status">
          {t("filters.showing", { shown, total })} · {t("filters.booksAffected", { count: booksAffected })}
        </p>
        {hasFilters && (
          <Link href={basePath} scroll={false} className="adm-link ebk-clear">
            {t("filters.clear")}
          </Link>
        )}
      </div>
    </section>
  );
}
