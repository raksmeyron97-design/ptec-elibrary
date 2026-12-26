"use client";

// What /search shows when there is no list: nothing asked yet, nothing found,
// and nothing left after the filters. Each offers the next step.

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import RequestBookButton from "@/components/ui/books/RequestBookButton";
import type { SearchResult } from "@/app/api/search/native/route";
import { Clock, Search, X } from "lucide-react";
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
            ))}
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
  return (
    <div className="sr-empty">
      <h2 className="font-record">{t("idleTitle")}</h2>
      <p>{t("idleBody")}</p>
      {recent.length > 0 && (
        <>
          <h3>
            {t("recentSearches")}
            <button type="button" onClick={onClear} className="sr-text">{t("clear")}</button>
          </h3>
          <div className="sr-empty-row">
            {recent.map((term) => (
              <span key={term} className="sr-recent">
                <Link href={searchFor(term)} prefetch={false}>
                  <Clock aria-hidden="true" />
                  {term}
                </Link>
                <button type="button" onClick={() => onRemove(term)} aria-label={t("removeRecent", { term })}>
                  <X aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        </>
      )}
      <h3>{t("suggestPopular")}</h3>
      <Terms terms={terms} />
      <div className="sr-empty-row sr-empty-foot">
        <Link href="/subjects" className="sr-text"><Search aria-hidden="true" />{t("browseSubjects")}</Link>
      </div>
    </div>
  );
}
