"use client";

// What /search shows when there is no list: nothing asked yet, nothing found,
// and nothing left after the filters. Each offers the next step.

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import RequestBookButton from "@/components/ui/books/RequestBookButton";
import type { SearchResult } from "@/app/api/search/native/route";
import { Clock, Library, X } from "lucide-react";
import { langFor } from "@/lib/i18n/script";
import { trackSearchClick } from "./result-display";

const searchFor = (term: string) => `/search?q=${encodeURIComponent(term)}`;

function Terms({ terms }: { terms: string[] }) {
  return (
    <div className="sr-empty-row">
      {terms.map((term) => (
        <Link key={term} href={searchFor(term)} prefetch={false} className="sr-line">{term}</Link>
      ))}
    </div>
  );
}

/** Nothing matched the filters, but the search itself did. */
export function NothingWithFilters({ onClear }: { onClear: () => void }) {
  const t = useTranslations("search");
  return (
    <div className="sr-empty">
      <h2 className="font-record">{t("noFilteredTitle")}</h2>
      <p>{t("noFilteredBody")}</p>
      <div className="sr-empty-row">
        <button type="button" onClick={onClear} className="sr-solid">{t("clearFilters")}</button>
      </div>
    </div>
  );
}

export function NothingFound({ query, terms, popular }: { query: string; terms: string[]; popular: SearchResult[] }) {
  const t = useTranslations("search");
  const tFooter = useTranslations("footer");
  return (
    <div className="sr-empty">
      <h2 className="font-record">{t("noResultsTitle", { query })}</h2>
      <p>{t("noResultsBody")}</p>
      {terms.length > 0 && (
        <>
          <h3>{t("trying")}</h3>
          <Terms terms={terms} />
        </>
      )}
      {popular.length > 0 && (
        <>
          <h3>{t("popularResources")}</h3>
          <ul>
            {popular.slice(0, 3).map((item) => (
              <li key={`${item.type}-${item.id}`}>
                <Link href={item.url} onClick={() => trackSearchClick(item, query, "no-results-popular")} className="sr-text">
                  {item.title}
                </Link>
              </li>
            )).flatMap((item) => [item, " "])}
          </ul>
        </>
      )}
      <h3>{t("stillLooking")}</h3>
      <div className="sr-empty-row">
        <RequestBookButton className="sr-solid" />
        <Link href="/contact" className="sr-line">{tFooter("askLibrarian")}</Link>
        <Link href="/subjects" className="sr-line">{t("browseSubjects")}</Link>
      </div>
    </div>
  );
}

/** /search before anything has been searched. */
export function SearchIdle({
  recent,
  terms,
  onRemove,
  onClear,
}: {
  recent: string[];
  terms: string[];
  onRemove: (term: string) => void;
  onClear: () => void;
}) {
  const t = useTranslations("search");
  const locale = useLocale();
  return (
    <div className="sr-start">
      <p className="sr-start-lead">{t("idleBody")}</p>
      {recent.length > 0 && (
        <section>
          <h2>
            {t("recentSearches")}
            <button type="button" onClick={onClear} className="sr-text">{t("clear")}</button>
          </h2>
          <ul className="sr-start-recent">
            {recent.slice(0, 5).map((term) => (
              <li key={term}>
                <Link href={searchFor(term)} prefetch={false}>
                  <Clock aria-hidden="true" />
                  <span lang={langFor(term, locale) ?? undefined}>{term}</span>
                </Link>
                <button type="button" onClick={() => onRemove(term)} aria-label={t("removeRecent", { term })}>
                  <X aria-hidden="true" />
                </button>
              </li>
            )).flatMap((item) => [item, " "])}
          </ul>
        </section>
      )}
      <section>
        <h2>{t("suggestPopular")}</h2>
        <ul className="sr-start-popular">
          {terms.map((term) => (
            <li key={term}>
              <Link href={searchFor(term)} prefetch={false} lang={langFor(term, locale) ?? undefined}>{term}</Link>
            </li>
          )).flatMap((item) => [item, " "])}
        </ul>
      </section>
      <Link href="/subjects" className="sr-line">
        <Library aria-hidden="true" />
        {t("browseSubjects")}
      </Link>
    </div>
  );
}
