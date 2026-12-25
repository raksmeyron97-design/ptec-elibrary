"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Search, X } from "lucide-react";
import { USERS_BASE_PATH, withUpdatedParams } from "@/lib/admin/users-url";

/** The search box, the filters given as children, and how many people match. */
export default function UserToolbar({
  totalItems,
  hasActiveFilters = false,
  children,
}: {
  totalItems: number;
  hasActiveFilters?: boolean;
  children?: ReactNode;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("adminUsers.toolbar");
  const tFilters = useTranslations("adminUsers.filters");
  // Lazy initializer: read the URL param once on mount, not on every render.
  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const inputRef = useRef<HTMLInputElement>(null);

  // Debounced URL push 350ms after the user stops typing.
  useEffect(() => {
    const current = searchParams.get("q") ?? "";
    if (query === current) return;
    const timer = setTimeout(() => {
      router.push(withUpdatedParams(searchParams, { q: query || null }));
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  function clearSearch() {
    setQuery("");
    // WCAG 3.2 / keyboard flow: pressing "clear" must not strand focus on a
    // button that just vanished — return it to the input the user was editing.
    inputRef.current?.focus();
  }

  return (
    <>
      <div className="ppl-tools">
        <div className="adm-find">
          <Search aria-hidden="true" />
          <label htmlFor="user-search" className="sr-only">
            {t("searchLabel")}
          </label>
          <input
            ref={inputRef}
            id="user-search"
            // type="text" + role="searchbox", not type="search": a native search
            // input makes Chromium add a caret-color style after mount, which
            // React reports as a hydration mismatch.
            type="text"
            role="searchbox"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
          />
          {query && (
            <button type="button" onClick={clearSearch} aria-label={t("clearSearch")} className="ppl-clear">
              <X aria-hidden="true" />
            </button>
          )}
        </div>
        {children}
      </div>
      <div className="ppl-count">
        <span aria-live="polite">{t("count", { count: totalItems })}</span>
        {hasActiveFilters && (
          <button type="button" className="adm-link" onClick={() => router.push(USERS_BASE_PATH)}>
            {tFilters("reset")}
          </button>
        )}
      </div>
    </>
  );
}
