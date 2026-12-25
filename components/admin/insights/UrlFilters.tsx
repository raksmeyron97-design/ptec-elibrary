"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SearchField } from "@/components/admin/kit";
import SearchableSelect, { type SearchableSelectOption } from "@/components/ui/search/SearchableSelect";

export type UrlPick = {
  param: string;
  label: string;
  value: string;
  /** Not written to the URL. */
  fallback: string;
  options: SearchableSelectOption[];
};

/**
 * The search box and dropdowns above a table. Every one is a URL parameter,
 * so a filtered view is a link, and the server decides which rows come back.
 *
 * The text box is debounced rather than submitted: a new URL 350 ms after the
 * last keystroke is one navigation per phrase instead of one per character.
 */
export default function UrlFilters({
  search,
  picks,
  pageParam,
  texts,
  keep,
  children,
}: {
  /** Left out when the list has no text search. */
  search?: { param: string; value: string; placeholder: string };
  picks: UrlPick[];
  /** Any change goes back to page 1 of this table. */
  pageParam: string;
  texts: { find: string; none: string };
  /** Always written: which tab the table is on. */
  keep?: Record<string, string>;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const searched = search?.value ?? "";
  const [term, setTerm] = useState(searched);
  const initial = useRef(true);

  // The URL can change under the box (back, another control): adjust the local
  // echo while rendering, not in an effect, per
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const [previous, setPrevious] = useState(searched);
  if (searched !== previous) {
    setPrevious(searched);
    setTerm(searched);
  }

  const push = (param: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(param, value);
    else next.delete(param);
    next.delete(pageParam);
    for (const [key, fixed] of Object.entries(keep ?? {})) next.set(key, fixed);
    router.push(`?${next.toString()}`, { scroll: false });
  };

  useEffect(() => {
    if (initial.current) {
      initial.current = false;
      return;
    }
    if (!search || term === searched) return;
    const timer = setTimeout(() => push(search.param, term.trim()), 350);
    return () => clearTimeout(timer);
    // `push` closes over the current params; re-creating it each render is fine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  return (
    <div className="ains-tools" style={{ "--ains-picks": picks.length } as React.CSSProperties}>
      {search && <SearchField value={term} onChange={setTerm} placeholder={search.placeholder} />}
      {picks.map((pick) => (
        <SearchableSelect
          key={pick.param}
          name=""
          chevron="down"
          ariaLabel={pick.label}
          options={pick.options}
          value={pick.value}
          onChange={(value) => push(pick.param, value === pick.fallback ? "" : value)}
          searchPlaceholder={texts.find}
          searchLabel={`${texts.find}: ${pick.label}`}
          noResultsText={texts.none}
        />
      ))}
      {children}
    </div>
  );
}
