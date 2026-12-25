"use client";

import { useLocale, useTranslations } from "next-intl";
import SearchableSelect, { type SearchableSelectOption } from "@/components/ui/search/SearchableSelect";
import { dateTimeFormat, relativeFromNow } from "@/components/admin/dashboard/formatters";

/* Small parts shared by the pages about people: Users, Library Team,
   Memberships and Roles. Their look is in app/admin-people.css. */

export type Figure = {
  key: string;
  value: React.ReactNode;
  label: React.ReactNode;
  note?: React.ReactNode;
};

/** The strip of numbers under the band. Place it directly after <PageHeader>. */
export function Figures({ items, label }: { items: Figure[]; label: string }) {
  return (
    <ul className="ppl-stats" aria-label={label} style={{ "--n": items.length } as React.CSSProperties}>
      {items.map((item) => (
        <li key={item.key}>
          <b>{item.value}</b>
          <span>{item.label}</span>
          {item.note !== undefined && <small>{item.note}</small>}
        </li>
      ))}
    </ul>
  );
}

/** A filter above a list: the searchable dropdown in the size of the search box. */
export function Pick({
  name,
  label,
  value,
  options,
  onChange,
}: {
  name: string;
  label: string;
  value: string;
  options: SearchableSelectOption[];
  onChange: (value: string) => void;
}) {
  const t = useTranslations("adminForm.select");
  return (
    <div className="ppl-pick">
      <SearchableSelect
        name={name}
        ariaLabel={label}
        value={value}
        onChange={onChange}
        options={options}
        chevron="down"
        menuClassName="ppl-pick-menu"
        placeholder={t("placeholder")}
        searchPlaceholder={t("search")}
        searchLabel={t("searchIn", { name: label })}
        noResultsText={t("noResults")}
      />
    </div>
  );
}

const ENGLISH_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Phnom_Penh",
});

/** "23 Dec 2026", the same on the server and in the browser in both languages. */
export function plainDate(iso: string | null | undefined, locale: string): string {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return "—";
  return locale === "km"
    ? dateTimeFormat("km", { day: "numeric", month: "short", year: "numeric" }).format(at)
    : ENGLISH_DATE.format(at);
}

export function DateText({ iso }: { iso: string | null | undefined }) {
  const locale = useLocale();
  return <time dateTime={iso ?? undefined}>{plainDate(iso, locale)}</time>;
}

/** "3 days ago"; a date once it is a month old; "Never" when there is none. */
export function AgoText({ iso }: { iso: string | null }) {
  const locale = useLocale();
  const t = useTranslations("adminUsers.time");
  const at = iso ? new Date(iso).getTime() : NaN;
  if (!iso || Number.isNaN(at)) return <>{t("never")}</>;
  // The clock moves between the server's render and the browser's.
  return (
    <time dateTime={iso} title={plainDate(iso, locale)} suppressHydrationWarning>
      {agoOrDate(iso, at, locale)}
    </time>
  );
}

function agoOrDate(iso: string, at: number, locale: string): string {
  const now = Date.now();
  return now - at >= 30 * 86_400_000 ? plainDate(iso, locale) : relativeFromNow(locale, iso, now);
}

/** Digits are grouped the same way in both languages. */
export function count(n: number): string {
  return n.toLocaleString("en-US");
}

/** A titled part of a page or panel. */
export function Part({
  title,
  description,
  actions,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="ppl-part">
      <div className="ppl-part-head">
        <div>
          <h2 className="ppl-h">{title}</h2>
          {description && <div className="ppl-sub">{description}</div>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
