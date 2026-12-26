"use client";

import type { ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

const SORTS = [
  ["relevance", "sortRelevance"],
  ["newest", "sortNewest"],
  ["oldest", "sortOldest"],
  ["title", "sortTitle"],
  ["views", "sortViews"],
  ["downloads", "sortDownloads"],
  ["rating", "sortRating"],
] as const;

export function SortSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useTranslations("search");
  return (
    <label className="sr-sort">
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={t("sortLabel")}>
        {SORTS.map(([id, label]) => (
          <option key={id} value={id}>{t(label)}</option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" />
    </label>
  );
}

/** The list's own controls, beside its heading: the order, and list or covers.
 *  The view is a display preference, not a filter, so it is not in the URL. */
export function ResultsTools<View extends string>({
  view,
  onView,
  label,
  options,
  children,
}: {
  view: View;
  onView: (view: View) => void;
  label: string;
  options: [id: View, label: string, Icon: LucideIcon][];
  children: ReactNode;
}) {
  return (
    <div className="sr-tools">
      {children}
      <div role="group" aria-label={label} className="sr-view">
        {options.map(([id, name, Icon]) => (
          <button key={id} type="button" aria-pressed={view === id} aria-label={name} title={name} onClick={() => onView(id)}>
            <Icon aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}
