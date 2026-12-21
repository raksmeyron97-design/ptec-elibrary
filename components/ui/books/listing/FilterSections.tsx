"use client";

// components/ui/books/listing/FilterSections.tsx
//
// The E-Books filters — Department, Language, Year added, Rating — drawn once
// and used twice: in the sticky sidebar from `lg` (FilterPanel) and in the
// phone's bottom sheet (MobileFilterSheet).
//
// Every control is a NATIVE checkbox or radio inside a GET form to the
// listing, so the filters work with no JavaScript at all (a <noscript> Apply
// button submits them; a repeated `dept=` is read as a list, see
// lib/books/listing.ts). With JavaScript a change navigates at once, through
// the page's ClientNavWrapper, and the control shows its new state in the
// same frame rather than after the round-trip.
//
// The URL is the only state: the component is keyed by it (see FilterPanel),
// so a navigation from anywhere — a hero pill, Clear all, Back — redraws it
// from the URL rather than keeping a stale local copy.

import { useId, useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, Plus, Search, Star } from "lucide-react";
import { useClientNav } from "@/components/ui/books/ClientNavWrapper";
import { isKhmer } from "@/lib/home/layout";
import {
  listingHref,
  listingNumber,
  toggleDept,
  type AddedBucket,
  type ListingQuery,
  type RatingBucket,
} from "@/lib/books/listing";

/** What the server worked out for the sections — plain data, no Maps. */
export type FilterModel = {
  /** Every department holding a book, largest first; `count` null = counts hidden. */
  departments: { name: string; count: number | null }[];
  languages: { value: string; label: string; count: number | null }[];
  added: { bucket: AddedBucket; label: string; count: number | null }[];
  addedAnyCount: number | null;
  rating: { bucket: RatingBucket; count: number | null }[];
  ratingAnyCount: number | null;
};

export type FilterLabels = {
  department: string;
  deptSearch: string;
  deptNoMatch: string;
  /** "Show all {count} departments" with the number already in. */
  deptShowAll: string;
  deptShowFewer: string;
  language: string;
  languageAll: string;
  added: string;
  addedAny: string;
  rating: string;
  ratingAny: string;
  ratingUp: string;
  /** "{stars} stars and up", per bucket, already filled in. */
  ratingStars: Record<RatingBucket, string>;
  apply: string;
};

/** Rows shown before "Show all N departments". */
const DEPT_PREVIEW = 6;

/** One filter row (label wrapping a native control). Shared with CatalogFilterSections. */
export const ROW =
  "group/row relative flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-2.5 transition-colors " +
  "hover:bg-surface-brand-soft lg:min-h-[38px]";

export function Count({ n, locale, active }: { n: number | null; locale: string; active?: boolean }) {
  if (n == null) return null;
  return (
    <span
      className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium tabular-nums ${
        active ? "bg-bg-surface text-brand" : "bg-paper text-text-muted"
      }`}
    >
      {listingNumber(n, locale)}
    </span>
  );
}

export function Section({
  title,
  children,
  id,
  defaultOpen = true,
}: {
  title: string;
  children: ReactNode;
  id: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-divider py-4 first:border-t-0 first:pt-1">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="focus-field flex min-h-11 w-full items-center justify-between gap-2 rounded-[8px] text-left text-[15px] font-semibold text-text-heading lg:min-h-9"
        >
          {title}
          <ChevronDown
            aria-hidden
            className={`size-4 text-text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h3>
      <div id={id} hidden={!open} className="mt-2">
        {children}
      </div>
    </div>
  );
}

function CheckMark() {
  return (
    <span
      aria-hidden
      className="eb-mark flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border border-border-strong bg-bg-surface transition-colors group-hover/row:border-brand peer-checked:border-brand peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand"
    >
      <Check className="eb-mark-tick size-3 text-brand-contrast" strokeWidth={3.2} />
    </span>
  );
}

export function RadioMark() {
  return (
    <span
      aria-hidden
      className="eb-mark flex size-[18px] shrink-0 items-center justify-center rounded-full border border-border-strong bg-bg-surface transition-colors group-hover/row:border-brand peer-checked:border-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand"
    >
      <span className="eb-mark-dot size-2 rounded-full bg-brand" />
    </span>
  );
}

const textLang = (s: string) => (isKhmer(s) ? { lang: "km", className: "font-kh leading-[1.75]" } : {});

export default function FilterSections({
  basePath,
  query,
  model,
  labels,
  locale,
  idPrefix,
}: {
  basePath: string;
  query: ListingQuery;
  model: FilterModel;
  labels: FilterLabels;
  locale: string;
  /** Keeps ids unique when the panel and the sheet are both in the page. */
  idPrefix: string;
}) {
  const { navigate } = useClientNav();
  const formId = useId();
  // The new state shows in the same frame; the navigation follows.
  const [state, setState] = useState(query);
  const [deptFilter, setDeptFilter] = useState("");
  const [showAllDepts, setShowAllDepts] = useState(false);

  const go = (next: ListingQuery) => {
    setState(next);
    navigate(listingHref(basePath, next, {}));
  };

  const visibleDepts = useMemo(() => {
    const needle = deptFilter.trim().toLowerCase();
    if (needle) return model.departments.filter((d) => d.name.toLowerCase().includes(needle));
    if (showAllDepts) return model.departments;
    // The first few, plus anything selected further down the list.
    return model.departments.filter((d, i) => i < DEPT_PREVIEW || state.dept.includes(d.name));
  }, [model.departments, deptFilter, showAllDepts, state.dept]);

  return (
    <form id={formId} method="get" action={basePath} onSubmit={(e) => e.preventDefault()}>
      {/* Without JavaScript the form carries the parameters the sections do
          not draw, so applying a filter keeps the search and the sort. */}
      {query.q && <input type="hidden" name="q" value={query.q} />}
      {query.sort && <input type="hidden" name="sort" value={query.sort} />}
      {query.size && <input type="hidden" name="size" value={query.size} />}

      {model.departments.length > 0 && (
        <Section title={labels.department} id={`${idPrefix}-dept`}>
          {model.departments.length > DEPT_PREVIEW && (
            <label className="relative mb-2 block">
              <span className="sr-only">{labels.deptSearch}</span>
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
              <input
                type="search"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                placeholder={labels.deptSearch}
                className="focus-field h-11 w-full rounded-[10px] border border-divider bg-bg-surface pl-9 pr-3 text-base text-text-heading placeholder:text-text-muted lg:h-10 lg:text-[14px]"
              />
            </label>
          )}
          <ul className="flex flex-col">
            {visibleDepts.map((d) => {
              const checked = state.dept.includes(d.name);
              return (
                <li key={d.name}>
                  <label className={`${ROW} ${checked ? "bg-surface-brand-soft" : ""}`}>
                    <input
                      type="checkbox"
                      name="dept"
                      value={d.name}
                      checked={checked}
                      onChange={() => go({ ...state, dept: toggleDept(state.dept, d.name) })}
                      className="peer sr-only"
                    />
                    <CheckMark />
                    <span {...textLang(d.name)} className={`min-w-0 flex-1 py-1.5 text-[15px] text-text-heading [overflow-wrap:anywhere] ${textLang(d.name).className ?? "leading-snug"}`}>
                      {d.name}
                    </span>
                    <Count n={d.count} locale={locale} active={checked} />
                  </label>
                </li>
              );
            })}
          </ul>
          {visibleDepts.length === 0 && <p className="px-2.5 py-2 text-[14px] text-text-muted">{labels.deptNoMatch}</p>}
          {!deptFilter && model.departments.length > DEPT_PREVIEW && (
            <button
              type="button"
              onClick={() => setShowAllDepts((v) => !v)}
              aria-expanded={showAllDepts}
              aria-controls={`${idPrefix}-dept`}
              className="focus-field mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-[8px] px-2.5 text-[14px] font-semibold text-brand hover:underline lg:min-h-9"
            >
              {!showAllDepts && <Plus aria-hidden className="size-4" />}
              {showAllDepts ? labels.deptShowFewer : labels.deptShowAll}
            </button>
          )}
        </Section>
      )}

      {model.languages.length > 1 && (
        <Section title={labels.language} id={`${idPrefix}-lang`}>
          <fieldset>
            <legend className="sr-only">{labels.language}</legend>
            <div className="flex rounded-[10px] bg-paper p-1">
              {[{ value: "", label: labels.languageAll, count: null as number | null }, ...model.languages].map((o) => {
                const checked = (state.language ?? "") === o.value;
                return (
                  <label
                    key={o.value || "all"}
                    className={`eb-press relative flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-[8px] px-2 text-[14px] font-medium lg:min-h-9 ${
                      checked ? "bg-bg-surface text-text-heading shadow-sm" : "text-text-muted hover:text-text-heading"
                    }`}
                  >
                    <input
                      type="radio"
                      name="language"
                      value={o.value}
                      checked={checked}
                      onChange={() => go({ ...state, language: o.value || undefined })}
                      className="peer sr-only"
                    />
                    <span className="rounded-[6px] px-1 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">
                      {o.label}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </Section>
      )}

      {model.added.length > 0 && (
        <Section title={labels.added} id={`${idPrefix}-added`}>
          <fieldset>
            <legend className="sr-only">{labels.added}</legend>
            {[{ bucket: "" as const, label: labels.addedAny, count: model.addedAnyCount }, ...model.added].map((o) => {
              const checked = (state.added ?? "") === o.bucket;
              return (
                <label key={o.bucket || "any"} className={`${ROW} ${checked ? "bg-surface-brand-soft" : ""}`}>
                  <input
                    type="radio"
                    name="added"
                    value={o.bucket}
                    checked={checked}
                    onChange={() => go({ ...state, added: o.bucket || undefined })}
                    className="peer sr-only"
                  />
                  <RadioMark />
                  <span className={`text-[15px] ${checked ? "font-medium text-brand" : "text-text-heading"}`}>{o.label}</span>
                  <Count n={o.count} locale={locale} active={checked} />
                </label>
              );
            })}
          </fieldset>
        </Section>
      )}

      {model.rating.length > 0 && (
        <Section title={labels.rating} id={`${idPrefix}-rating`}>
          <fieldset>
            <legend className="sr-only">{labels.rating}</legend>
            {[{ bucket: "" as const, count: model.ratingAnyCount }, ...model.rating].map((o) => {
              const checked = (state.rating ?? "") === o.bucket;
              const stars = Number(o.bucket);
              return (
                <label key={o.bucket || "any"} className={`${ROW} ${checked ? "bg-surface-brand-soft" : ""}`}>
                  <input
                    type="radio"
                    name="rating"
                    value={o.bucket}
                    checked={checked}
                    onChange={() => go({ ...state, rating: o.bucket || undefined })}
                    className="peer sr-only"
                  />
                  <RadioMark />
                  {o.bucket ? (
                    <span className="flex items-center gap-1.5 text-[15px] text-text-heading">
                      <span className="sr-only">{labels.ratingStars[o.bucket]}</span>
                      <span aria-hidden className="flex">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`size-3.5 ${s <= stars ? "fill-accent text-accent" : "text-border-strong"}`}
                          />
                        ))}
                      </span>
                      <span aria-hidden>{labels.ratingUp}</span>
                    </span>
                  ) : (
                    <span className="text-[15px] text-text-heading">{labels.ratingAny}</span>
                  )}
                  <Count n={o.count} locale={locale} active={checked} />
                </label>
              );
            })}
          </fieldset>
        </Section>
      )}

      <noscript>
        <button
          type="submit"
          formNoValidate
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-[10px] bg-brand px-4 text-[15px] font-semibold text-brand-contrast"
        >
          {labels.apply}
        </button>
      </noscript>
    </form>
  );
}
