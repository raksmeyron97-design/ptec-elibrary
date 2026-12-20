"use client";

// components/ui/books/listing/CatalogFilterSections.tsx
//
// The Physical Library's filters — Availability, Subject (Dewey class),
// Language — drawn once and used twice: in the sticky sidebar from `lg`
// (FilterPanel) and in the phone's bottom sheet (MobileFilterSheet). The
// rows, marks and collapsible sections are the E-Books ones
// (FilterSections' exported primitives), so the two listings filter alike.
//
// Subject is ONE choice, not several: the catalogue's `category` parameter is
// single-valued and its counts are disjunctive over exactly that
// (lib/catalogs/facets.ts), so the rows are radios with an "All subjects"
// row first rather than checkboxes the URL could not hold.
//
// Every control is a native radio inside a GET form to the listing, so the
// filters work with no JavaScript (a <noscript> Apply button submits them,
// carrying the search, the sort and the page size). With JavaScript a change
// navigates at once and the row shows its new state in the same frame. Every
// URL is built by the page; this component builds none.

import { useMemo, useState } from "react";
import { BookOpen, Plus, Search } from "lucide-react";
import { useClientNav } from "@/components/ui/books/ClientNavWrapper";
import AvailabilitySwitch from "./AvailabilitySwitch";
import { Count, ROW, RadioMark, Section } from "./FilterSections";

export type CatalogFilterOption = {
  value: string;
  label: string;
  count: number | null;
  href: string;
};

export type CatalogSubjectOption = CatalogFilterOption & {
  /** The Dewey class ("300"), or null for a shelf outside the classes (fiction, textbooks). */
  code: string | null;
};

export type CatalogFilterModel = {
  /** The availability switch; null when it cannot be offered. */
  availability: { href: string; checked: boolean; count: number | null } | null;
  subjectAll: CatalogFilterOption;
  subjects: CatalogSubjectOption[];
  /** The selected subject's value, "" for all. */
  subject: string;
  languageAll: CatalogFilterOption;
  languages: CatalogFilterOption[];
  language: string;
  /** Parameters the sections do not draw, kept by the no-JS Apply. */
  keep: Record<string, string | undefined>;
};

export type CatalogFilterLabels = {
  availability: string;
  availableNow: string;
  subject: string;
  subjectFind: string;
  subjectNoMatch: string;
  /** "Show all {count} subjects", the number already in. */
  subjectShowAll: string;
  subjectShowFewer: string;
  language: string;
  apply: string;
};

/** Rows shown before "Show all N subjects". */
const SUBJECT_PREVIEW = 7;

const KHMER = /[\u1780-\u17FF]/;

export default function CatalogFilterSections({
  action,
  model,
  labels,
  locale,
  idPrefix,
}: {
  action: string;
  model: CatalogFilterModel;
  labels: CatalogFilterLabels;
  locale: string;
  /** Keeps ids unique when the panel and the sheet are both in the page. */
  idPrefix: string;
}) {
  const { navigate } = useClientNav();
  const [subject, setSubject] = useState(model.subject);
  const [language, setLanguage] = useState(model.language);
  const [filter, setFilter] = useState("");
  const [showAll, setShowAll] = useState(false);

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (needle) {
      return model.subjects.filter((s) => s.label.toLowerCase().includes(needle) || (s.code ?? "").startsWith(needle));
    }
    if (showAll) return model.subjects;
    // The first few, plus the selected one if it sits further down.
    return model.subjects.filter((s, i) => i < SUBJECT_PREVIEW || s.value === subject);
  }, [model.subjects, filter, showAll, subject]);

  const choose = (setter: (v: string) => void, option: CatalogFilterOption) => {
    setter(option.value);
    navigate(option.href);
  };

  return (
    <form method="get" action={action} onSubmit={(e) => e.preventDefault()}>
      {Object.entries(model.keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}

      {model.availability && (
        <Section title={labels.availability} id={`${idPrefix}-avail`}>
          <AvailabilitySwitch
            href={model.availability.href}
            checked={model.availability.checked}
            label={labels.availableNow}
            count={model.availability.count}
            locale={locale}
          />
        </Section>
      )}

      {model.subjects.length > 0 && (
        <Section title={labels.subject} id={`${idPrefix}-subject`}>
          {model.subjects.length > SUBJECT_PREVIEW && (
            <label className="relative mb-2 block">
              <span className="sr-only">{labels.subjectFind}</span>
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={labels.subjectFind}
                className="focus-field h-11 w-full rounded-[10px] border border-divider bg-bg-surface pl-9 pr-3 text-base text-text-heading placeholder:text-text-muted lg:h-10 lg:text-[14px]"
              />
            </label>
          )}
          <fieldset>
            <legend className="sr-only">{labels.subject}</legend>
            <ul className="flex flex-col">
              {[model.subjectAll, ...visible].map((o) => {
                const checked = subject === o.value;
                const code = "code" in o ? (o as CatalogSubjectOption).code : undefined;
                const km = KHMER.test(o.label);
                return (
                  <li key={o.value || "all"}>
                    <label className={`${ROW} ${checked ? "bg-surface-brand-soft" : ""}`}>
                      <input
                        type="radio"
                        name="category"
                        value={o.value}
                        checked={checked}
                        onChange={() => choose(setSubject, o)}
                        className="peer sr-only"
                      />
                      <RadioMark />
                      {code !== undefined &&
                        (code ? (
                          <span className="shrink-0 rounded-[6px] bg-brand px-1.5 py-0.5 text-[11.5px] font-bold tabular-nums text-brand-contrast">
                            {code}
                          </span>
                        ) : (
                          <span aria-hidden className="flex h-[22px] w-[34px] shrink-0 items-center justify-center rounded-[6px] bg-gold-50 text-gold-700">
                            <BookOpen className="size-3.5" />
                          </span>
                        ))}
                      <span
                        lang={km ? "km" : undefined}
                        className={`min-w-0 flex-1 py-1.5 text-[15px] [overflow-wrap:anywhere] ${km ? "font-kh leading-[1.75]" : "leading-snug"} ${
                          checked ? "font-medium text-brand" : "text-text-heading"
                        }`}
                      >
                        {o.label}
                      </span>
                      <Count n={o.count} locale={locale} active={checked} />
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          {visible.length === 0 && <p className="px-2.5 py-2 text-[14px] text-text-muted">{labels.subjectNoMatch}</p>}
          {!filter && model.subjects.length > SUBJECT_PREVIEW && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              aria-controls={`${idPrefix}-subject`}
              className="focus-field mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-[8px] px-2.5 text-[14px] font-semibold text-brand hover:underline lg:min-h-9"
            >
              {!showAll && <Plus aria-hidden className="size-4" />}
              {showAll ? labels.subjectShowFewer : labels.subjectShowAll}
            </button>
          )}
        </Section>
      )}

      {model.languages.length > 1 && (
        <Section title={labels.language} id={`${idPrefix}-lang`}>
          <fieldset>
            <legend className="sr-only">{labels.language}</legend>
            {[model.languageAll, ...model.languages].map((o) => {
              const checked = language === o.value;
              return (
                <label key={o.value || "all"} className={`${ROW} ${checked ? "bg-surface-brand-soft" : ""}`}>
                  <input
                    type="radio"
                    name="language"
                    value={o.value}
                    checked={checked}
                    onChange={() => choose(setLanguage, o)}
                    className="peer sr-only"
                  />
                  <RadioMark />
                  <span className={`text-[15px] ${checked ? "font-medium text-brand" : "text-text-heading"} ${KHMER.test(o.label) ? "font-kh leading-[1.75]" : ""}`}>
                    {o.label}
                  </span>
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
