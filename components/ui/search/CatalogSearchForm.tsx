// components/ui/search/CatalogSearchForm.tsx
//
// The Physical Library search box. A real GET form: once the app has hydrated,
// next/form turns the submit into a client navigation; before that — a slow
// phone whose bundle has not arrived, or a bundle that failed to load — the
// browser submits `?q=…&in=…` itself and the server renders the result. The
// previous bar was a client component whose input had no `name`, so until
// hydration it submitted nothing, and its only label was the placeholder.
//
// Drawn as the listing heroes' search bar (hero-search-styles.ts — the same
// look as the E-Books HeroSearch): a white bar in a frosted frame on the navy
// hero. Its pill is the FIELD PICKER — "Search in": all fields, title, author,
// subject, ISBN, call number, barcode — a native select, so keyboards, screen
// readers and phone pickers all work with no code of ours. It stays visible
// on a phone, narrower: unlike the E-Books scope it changes what is searched.
//
// Filters already applied ride along as hidden inputs, so searching inside a
// category stays inside it. `page` deliberately does not: a new query starts
// at page 1.

import Form from "next/form";
import { useTranslations } from "next-intl";
import { ChevronDown, ListFilter, Search } from "lucide-react";
import { CATALOG_SEARCH_SCOPES, type CatalogSearchScope } from "@/lib/catalogs/search-scope";
import {
  HERO_SCOPE_CHEVRON,
  HERO_SCOPE_ICON,
  HERO_SCOPE_SELECT,
  HERO_SCOPE_WRAP,
  HERO_SEARCH_BAR,
  HERO_SEARCH_FRAME,
  HERO_SEARCH_ICON,
  HERO_SEARCH_INPUT,
  HERO_SEARCH_SUBMIT,
} from "@/components/ui/books/listing/hero-search-styles";

type Props = {
  /** The locale-prefixed listing path ("/catalogs" or "/km/catalogs"). */
  action: string;
  q?: string;
  scope: CatalogSearchScope;
  /** Active filters to carry into the new search. Empty values are dropped. */
  keep: Record<string, string | undefined>;
};

export default function CatalogSearchForm({ action, q, scope, keep }: Props) {
  const t = useTranslations("catalogs");
  return (
    <Form action={action} prefetch={false} role="search" aria-label={t("searchLandmark")} className={HERO_SEARCH_FRAME}>
      {Object.entries(keep).map(([name, value]) =>
        value ? <input key={name} type="hidden" name={name} value={value} /> : null,
      )}

      <div className={HERO_SEARCH_BAR}>
        <label htmlFor="catalog-search-scope" className="sr-only">{t("searchIn")}</label>
        <span className={`${HERO_SCOPE_WRAP} max-w-[42%] sm:max-w-none`}>
          <ListFilter aria-hidden className={`${HERO_SCOPE_ICON} max-sm:hidden`} />
          {/* Keyed so a navigation that changes the query (Back, a cleared
              filter) remounts the field with the new value — defaultValue is
              read once. text-base below sm: iOS zooms into any smaller field. */}
          <select
            key={scope}
            id="catalog-search-scope"
            name="in"
            defaultValue={scope === "all" ? "" : scope}
            className={`${HERO_SCOPE_SELECT} w-full truncate max-sm:pl-3 max-sm:text-base`}
          >
            {CATALOG_SEARCH_SCOPES.map((s) => (
              // "all" submits an empty value, so the default search keeps a clean URL.
              <option key={s} value={s === "all" ? "" : s}>{t(`scope.${s}`)}</option>
            ))}
          </select>
          <ChevronDown aria-hidden className={HERO_SCOPE_CHEVRON} />
        </span>

        <Search aria-hidden className={`${HERO_SEARCH_ICON} max-sm:hidden`} />
        <label htmlFor="catalog-search-q" className="sr-only">{t("searchLabel")}</label>
        <input
          key={q ?? ""}
          id="catalog-search-q"
          name="q"
          type="search"
          defaultValue={q ?? ""}
          autoComplete="off"
          enterKeyHint="search"
          placeholder={t("searchPlaceholder")}
          className={`${HERO_SEARCH_INPUT} max-sm:pl-1`}
        />

        <button type="submit" className={HERO_SEARCH_SUBMIT}>
          <Search aria-hidden className="size-4" />
          <span className="max-sm:sr-only">{t("searchButton")}</span>
        </button>
      </div>
    </Form>
  );
}
