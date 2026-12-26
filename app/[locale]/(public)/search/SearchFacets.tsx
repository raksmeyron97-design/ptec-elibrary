"use client";

// The filters for /search: Availability, Subject, Language and Year. (What
// KIND of record is the tab row's job, so there is no Format group.)
// Selections are multi-select checkboxes whose state lives entirely in the
// URL — the parent owns toggling — and counts come from the API's facetCounts,
// which follow the exclude-own-dimension rule, so adding a second language
// shows what it would contribute instead of zero.

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import type { FacetCount, FacetDimension, FacetSelections, SearchFacetCounts } from "@/lib/search/facets";
import { AVAILABILITY_VALUES, isAvailability } from "@/lib/search/availability";
import { isSubjectClass } from "@/lib/search/subject-class";
import { languageOf } from "./result-display";
import YearRange from "./YearRange";

const COLLAPSED_LIMIT = 6;

/** Digital values first, then physical, in the vocabulary's own order;
 *  anything else (an old link's value) trails, still uncheckable. */
function orderAvailability(items: FacetCount[]): FacetCount[] {
  const rank = (v: string) => {
    const i = (AVAILABILITY_VALUES as readonly string[]).indexOf(v);
    return i === -1 ? AVAILABILITY_VALUES.length : i;
  };
  return [...items].sort((a, b) => rank(a.value) - rank(b.value) || b.count - a.count);
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A collapsible group. Native <details>: it opens without JavaScript and
 *  remembers its own state while the answers underneath it change. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details open className="sr-group">
      <summary>
        {title}
        <ChevronDown aria-hidden="true" />
      </summary>
      <div role="group" aria-label={title}>{children}</div>
    </details>
  );
}

function Options({
  dim,
  items,
  selected,
  labelOf,
  onToggle,
}: {
  dim: FacetDimension;
  items: FacetCount[];
  /** From the address, not the answer: a tick appears when it is clicked, not when the results land. */
  selected: string[];
  labelOf: (value: string) => string;
  onToggle: (dim: FacetDimension, value: string) => void;
}) {
  const t = useTranslations("search");
  const [expanded, setExpanded] = useState(false);
  const isOn = (value: string) => selected.some((s) => same(s, value));
  // Selected values must never hide behind "Show more" — they'd be un-uncheckable.
  const visible = expanded ? items : items.filter((item, i) => i < COLLAPSED_LIMIT || isOn(item.value));

  return (
    <>
      {visible.map((item) => (
        <label key={item.value} className="sr-opt">
          <input
            type="checkbox"
            checked={isOn(item.value)}
            onChange={() => onToggle(dim, item.value)}
            data-facet-dim={dim}
            data-facet-value={item.value}
          />
          <span>{labelOf(item.value)}</span>
          <em data-facet-count={dim}>{item.count}</em>
        </label>
      ))}
      {items.length > COLLAPSED_LIMIT && (
        <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} className="sr-text">
          {expanded ? t("facetShowLess") : t("facetShowMore")}
        </button>
      )}
    </>
  );
}

type SearchFacetsProps = {
  facetCounts: SearchFacetCounts;
  selections: FacetSelections;
  /** Results the other filters keep that have no year on record. */
  withoutYear: number;
  /** Print records carry no year (the PMB export had none), so the Physical library hides Year. */
  showYears?: boolean;
  selectedCount: number;
  onToggle: (dim: FacetDimension, value: string) => void;
  onYears: (value: string | null) => void;
  onClearAll: () => void;
  /** "panel" is the desktop sidebar card. "sheet" renders inside the phone
   *  GlassSheet, which supplies the title and the Clear action itself. */
  variant?: "panel" | "sheet";
};

export default function SearchFacets({
  facetCounts,
  selections,
  withoutYear,
  showYears = true,
  selectedCount,
  onToggle,
  onYears,
  onClearAll,
  variant = "panel",
}: SearchFacetsProps) {
  const t = useTranslations("search");
  // A dimension an older (or cached) answer does not carry is simply empty.
  const itemsOf = (dim: FacetDimension) => facetCounts[dim] ?? [];

  // Subject = one DDC class vocabulary over both libraries (Phase 9.2,
  // lib/search/subject-class.ts), 370 Education on its own. The category-NAME
  // dimension (`subjects`, ?subject=) still filters for old links and the
  // advanced search, but is not listed here.
  const groups: { dim: FacetDimension; title: string; items: FacetCount[]; labelOf: (value: string) => string }[] = [
    {
      dim: "availability",
      title: t("advFieldAvailability"),
      items: orderAvailability(itemsOf("availability")),
      labelOf: (value) => (isAvailability(value) ? t(`availabilityValue.${value}`) : value),
    },
    {
      dim: "classes",
      title: t("advFieldSubject"),
      items: itemsOf("classes"),
      labelOf: (value) => (isSubjectClass(value) ? t(`subjectClass.${value}`) : value),
    },
    { dim: "langs", title: t("advFieldLanguage"), items: itemsOf("langs"), labelOf: (value) => languageOf(value, t) },
  ];
  // One year is not a range. A year already chosen must stay removable.
  const years = itemsOf("years");
  const yearsShown = showYears && (years.length > 1 || (years.length > 0 && selections.years.length > 0));

  return (
    <div data-testid="search-facets" className={variant === "sheet" ? "sr-facets sr-facets--sheet" : "sr-facets"}>
      {variant === "panel" && (
        <div className="sr-facets-head">
          <h2>{t("filter")}</h2>
          <button type="button" onClick={onClearAll} disabled={selectedCount === 0} className="sr-text">
            {t("clearAll")}
          </button>
        </div>
      )}
      {groups.map((group) =>
        group.items.length > 0 ? (
          <Group key={group.dim} title={group.title}>
            <Options dim={group.dim} items={group.items} selected={selections[group.dim]} labelOf={group.labelOf} onToggle={onToggle} />
          </Group>
        ) : null,
      )}
      {yearsShown && (
        <Group title={t("advFieldYear")}>
          <YearRange counts={years} selected={selections.years} withoutYear={withoutYear} onChange={onYears} />
        </Group>
      )}
    </div>
  );
}
