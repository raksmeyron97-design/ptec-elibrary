"use client";

// The frame of a filtered list (/journals, /theses): the filters on the left,
// the count, the order and the list. From `lg` the filters are always there;
// below it a button opens the same form above the list.
//
// The filters are native checkboxes in a GET form, so they work without
// JavaScript (a <noscript> button submits them). With it, a change navigates
// at once, and the box shows its new state before the answer arrives. The
// address is the only lasting state.
//
// The frame knows no collection: it is given the address's parameters and
// their order, and the filters that may change them.

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import { useClientNav } from "@/components/ui/books/ClientNavWrapper";
import { BUTTON_PRIMARY, BUTTON_SECONDARY, TEXT_LINK_BUTTON } from "@/components/ui/record/styles";

/** One parameter of the address; a filter with several values repeats its name. */
export type Param = readonly [name: string, value: string];

export type FilterGroup = {
  /** The parameter it sets. */
  key: string;
  heading: string;
  options: { value: string; label: string; lang?: string; count: number }[];
  /** "Show all 14", for a long list of values. */
  showAll: string;
};

/** A filter with too many values for a column: a searchable dropdown, one value at a time. */
export type FilterPicker = {
  key: string;
  /** Names the dropdown, e.g. "Author". */
  label: string;
  /** Shown while nothing is chosen, e.g. "Any author". */
  any: string;
  searchLabel: string;
  options: { value: string; label: string }[];
};

/** Written on the server: a page's own messages are not all sent to the browser. */
export type ListingLabels = {
  filters: string;
  filterHeading: string;
  /** "2 filters applied", read after the Filters button. */
  applied: string;
  apply: string;
  showFewer: string;
  /** "Show 12 articles", the phone panel's closing button. */
  showResults: string;
  /** Heading of the dropdowns; needed when there are any. */
  pickers?: string;
  results: string;
  sortBy: string;
  sortSearchLabel: string;
  /** Inside every dropdown: "Search…" and "No results found". */
  selectSearch: string;
  selectNone: string;
};

/** Values shown before "Show all N". */
const PREVIEW = 8;

const isOn = (params: readonly Param[], key: string, value: string) => params.some(([k, v]) => k === key && v === value);

const toggled = (params: readonly Param[], key: string, value: string): Param[] =>
  isOn(params, key, value) ? params.filter(([k, v]) => k !== key || v !== value) : [...params, [key, value]];

/** One value for a parameter; none when it is empty. */
const chosen = (params: readonly Param[], key: string, value: string): Param[] => [
  ...params.filter(([k]) => k !== key),
  ...(value ? [[key, value] as const] : []),
];

const hrefOf = (basePath: string, params: readonly Param[]) => {
  const qs = new URLSearchParams(params.map(([k, v]) => [k, v])).toString();
  return `${basePath}${qs ? `?${qs}` : ""}`;
};

export default function FilteredListing({
  basePath,
  params: served,
  order,
  groups,
  pickers = [],
  total,
  countLabel,
  appliedCount,
  labels,
  sort,
  sortOptions,
  children,
}: {
  /** Locale-prefixed listing path. */
  basePath: string;
  /** The address's parameters, without the page number. */
  params: readonly Param[];
  /** Every parameter name, in the order an address writes them. */
  order: readonly string[];
  /** Only the filters that can narrow the list. No group and no picker: no filter column. */
  groups: FilterGroup[];
  pickers?: FilterPicker[];
  total: number;
  countLabel: string;
  /** Values chosen in the filter column. */
  appliedCount: number;
  labels: ListingLabels;
  sort: string;
  /** Empty when there is nothing to put in order. */
  sortOptions: { value: string; label: string }[];
  children: ReactNode;
}) {
  const { navigate, isPending } = useClientNav();
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  // The choice in progress, until the server's answer for the address replaces it.
  const address = hrefOf(basePath, served);
  const [state, setState] = useState({ address, params: served });
  if (state.address !== address) setState({ address, params: served });
  const params = state.address === address ? state.params : served;

  const go = (changed: readonly Param[]) => {
    // A stable sort: the values of one filter stay in the order they were ticked.
    const next = [...changed].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
    setState({ address, params: next });
    navigate(hrefOf(basePath, next));
  };

  // On a slow connection a box can be ticked before this script runs. The tick
  // stays on screen, so apply it rather than show a filter that does nothing.
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    let next = served;
    for (const box of formRef.current?.querySelectorAll<HTMLInputElement>("input[type=checkbox]") ?? []) {
      if (box.checked !== isOn(served, box.name, box.value)) next = toggled(next, box.name, box.value);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one correction, from what the DOM holds
    if (next !== served) go(next);
    // Once, for what happened before the script was ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const drawn = new Set<string>(groups.map((g) => g.key));
  const kept = params.filter(([key]) => !drawn.has(key));
  const hasFilters = groups.length + pickers.length > 0;

  return (
    <div
      className={`grid grid-cols-2 gap-x-3 pt-4 lg:gap-x-0 lg:pt-7 ${
        hasFilters ? "lg:grid-cols-[260px_minmax(0,1fr)_auto] lg:grid-rows-[auto_1fr]" : "lg:grid-cols-[minmax(0,1fr)_auto]"
      }`}
    >
      {hasFilters && (
        <>
          <noscript>
            <style>{".jl-panel{display:block!important}.jl-script{display:none!important}"}</style>
          </noscript>
          <button
            ref={toggleRef}
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
            className={`jl-script ${BUTTON_SECONDARY} lg:hidden ${open || sortOptions.length === 0 ? "col-span-2" : ""}`}
          >
            <SlidersHorizontal aria-hidden="true" />
            {labels.filters}
            {appliedCount > 0 && (
              <>
                <span aria-hidden="true">({appliedCount})</span>
                <span className="sr-only">{labels.applied}</span>
              </>
            )}
          </button>
          <aside
            id={panelId}
            aria-label={labels.filters}
            className={`jl-panel col-span-2 min-w-0 pt-5 lg:col-span-1 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:block lg:pr-16 lg:pt-0 ${open ? "" : "max-lg:hidden"}`}
          >
            <h2 className="pb-3.5 text-[16px] font-semibold text-text-heading max-lg:sr-only">{labels.filterHeading}</h2>
            <form ref={formRef} method="get" action={basePath} onSubmit={(e) => e.preventDefault()}>
              {kept.map(([name, value]) => (
                <input key={`${name}-${value}`} type="hidden" name={name} value={value} />
              ))}
              {groups.map((group) => (
                <Group key={group.key} group={group} params={params} showFewer={labels.showFewer} onToggle={(value) => go(toggled(params, group.key, value))} />
              ))}
              <noscript>
                <button type="submit" className={`${BUTTON_SECONDARY} mt-2 w-full`}>{labels.apply}</button>
              </noscript>
            </form>
            {/* Outside the form, which already sends their values with the rest.
                Without JavaScript the search box finds the same names and words. */}
            {pickers.length > 0 && (
              <div role="group" aria-labelledby={`${panelId}-pickers`} className="jl-script border-t border-divider py-4 lg:py-[18px]">
                <p id={`${panelId}-pickers`} className="pb-2.5 text-[15px] font-semibold text-text-heading">
                  {labels.pickers}
                </p>
                <div className="grid gap-2.5 max-lg:[&_button]:h-12">
                  {pickers.map((picker) => (
                    <SearchableSelect
                      key={picker.key}
                      name={picker.key}
                      value={params.find(([k]) => k === picker.key)?.[1] ?? ""}
                      onChange={(value) => go(chosen(params, picker.key, value))}
                      options={[{ value: "", label: picker.any }, ...picker.options]}
                      ariaLabel={picker.label}
                      chevron="down"
                      menuClassName="jr-menu"
                      searchPlaceholder={labels.selectSearch}
                      searchLabel={picker.searchLabel}
                      noResultsText={labels.selectNone}
                    />
                  ))}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                toggleRef.current?.focus();
              }}
              className={`jl-script ${BUTTON_PRIMARY} mb-3 mt-2 w-full lg:hidden`}
            >
              {labels.showResults}
            </button>
          </aside>
        </>
      )}

      {sortOptions.length > 0 && (
        <div
          className={`jl-script flex items-center justify-end gap-2.5 text-[14.5px] text-text-muted lg:col-start-[-2] lg:row-start-1 lg:pb-3 max-lg:[&_button]:h-12 ${
            hasFilters && !open ? "" : "col-span-2 max-lg:pt-1 lg:col-span-1"
          }`}
        >
          <span aria-hidden="true" className="whitespace-nowrap max-lg:hidden">{labels.sortBy}</span>
          <div className="w-full lg:w-[180px]">
            <SearchableSelect
              name="sort"
              value={sort}
              onChange={(value) => go(chosen(params, "sort", value === "newest" ? "" : value))}
              options={sortOptions}
              ariaLabel={labels.sortBy}
              chevron="down"
              menuClassName="jr-menu"
              placement="bottom"
              searchPlaceholder={labels.selectSearch}
              searchLabel={labels.sortSearchLabel}
              noResultsText={labels.selectNone}
            />
          </div>
        </div>
      )}

      <p
        aria-live="polite"
        data-results-total={total}
        className={`col-span-2 pb-2 pt-4 text-[16px] font-semibold text-text-heading lg:col-span-1 lg:row-start-1 lg:self-center lg:pb-3 lg:pt-0 ${
          hasFilters ? "lg:col-start-2" : "lg:col-start-1"
        }`}
      >
        {countLabel}
      </p>

      <section
        aria-labelledby={`${panelId}-results`}
        // The present list stays, dimmed, until the next one is here.
        data-pending={isPending ? "" : undefined}
        aria-busy={isPending}
        className={`jr-list col-span-2 min-w-0 border-t border-border-strong ${hasFilters ? "lg:col-start-2" : "lg:col-start-1"}`}
      >
        <h2 id={`${panelId}-results`} className="sr-only">{labels.results}</h2>
        {children}
      </section>
    </div>
  );
}

function Group({
  group,
  params,
  showFewer,
  onToggle,
}: {
  group: FilterGroup;
  params: readonly Param[];
  showFewer: string;
  onToggle: (value: string) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all
    ? group.options
    : group.options.filter((o, i) => i < PREVIEW || isOn(params, group.key, o.value));
  return (
    <fieldset className="min-w-0 border-t border-divider py-4 lg:py-[18px]">
      <legend className="float-left w-full pb-1.5 text-[15px] font-semibold text-text-heading">{group.heading}</legend>
      <ul className="clear-both">
        {shown.map((o) => (
          <li key={o.value}>
            <label className="flex min-h-11 cursor-pointer items-start gap-2.5 py-2.5 text-[15px] leading-[1.45] text-text-body hover:text-text-heading lg:min-h-0 lg:py-[5px] lg:text-[14.5px] [&:lang(km)]:leading-[1.75]">
              <input
                type="checkbox"
                name={group.key}
                value={o.value}
                checked={isOn(params, group.key, o.value)}
                onChange={() => onToggle(o.value)}
                className="mt-0.5 size-[17px] shrink-0 cursor-pointer accent-[var(--ptec-brand)] [&:lang(km)]:mt-1"
              />
              <span lang={o.lang} className="min-w-0 flex-1 [overflow-wrap:anywhere]">{o.label}</span>
              <span className="tabular-nums text-text-muted">{o.count}</span>
            </label>
          </li>
        ))}
      </ul>
      {group.options.length > PREVIEW && (
        <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className={`jl-script ${TEXT_LINK_BUTTON} mt-1.5 min-h-11 text-[14px] lg:min-h-8`}>
          {all ? showFewer : group.showAll}
        </button>
      )}
    </fieldset>
  );
}
