"use client";

// The search bar on the navy band: which library, the field, Search — and the
// suggestions under it.
//
// A real GET form (9.3): without JavaScript it submits itself, taking the rest
// of the search (filters, sort) with it but never the page number, and the
// library picker is one of its fields. With JavaScript onSubmit takes over.

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, Clock, Search, TrendingUp, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Suggestion } from "@/app/api/books/suggestions/route";
import type { useBookSuggestions } from "@/components/ui/search/useBookSuggestions";
import { langFor } from "@/lib/i18n/script";
import { Cover, Marked } from "./result-display";

export type Scope = "all" | "digital" | "physical";
const SCOPE_IDS: Scope[] = ["all", "digital", "physical"];
const SCOPE_LABEL_KEY = {
  all: "scopeAll",
  digital: "scopeDigital",
  physical: "scopePhysical",
} as const satisfies Record<Scope, string>;

const GROUP_LABEL_KEY = {
  book: "suggestBooks",
  author: "suggestAuthors",
  category: "suggestCategories",
  research: "suggestTheses",
  publication: "suggestPublications",
  catalog: "suggestCatalog",
  learning_path: "suggestLearningPaths",
  post: "suggestNews",
} as const satisfies Record<Suggestion["type"], string>;

type SearchFieldProps = {
  field: ReturnType<typeof useBookSuggestions>;
  hydrated: boolean;
  /** The committed search's parameters, kept by a submit without JavaScript. */
  params: URLSearchParams;
  scope: Scope;
  onScope: (scope: Scope) => void;
  onSubmit: (term: string) => void;
  onPick: (suggestion: Suggestion) => void;
  recent: string[];
  trending: string[];
  /** The Advanced search button, beside the bar (its dialog holds its own <form>). */
  children: ReactNode;
};

export default function SearchField({
  field,
  hydrated,
  params,
  scope,
  onScope,
  onSubmit,
  onPick,
  recent,
  trending,
  children,
}: SearchFieldProps) {
  const t = useTranslations("search");
  const locale = useLocale();
  const { query: input, setQuery: setInput, suggestions, loading, open, setOpen, activeIdx, setActiveIdx, grouped, groupOrder } = field;
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // Close the suggestions on a click anywhere else.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [setOpen]);

  // Keyboard "/" shortcut
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName)) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const typing = input.length >= 2;
  /**
   * Whether the suggestions are actually ON THE PAGE. `open` alone is not that
   * question — there must also be something to show — so one derived value
   * feeds the ARIA attributes and the render, and they cannot disagree.
   */
  const shown = open && (typing || recent.length > 0 || trending.length > 0);
  // Only a real option list may be a listbox: recents, trending and the
  // loading line are not options.
  const isListbox = typing && suggestions.length > 0;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const term = input.trim();
    if (term) onSubmit(term);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, -1));
    } else if (e.key === "Enter" && activeIdx >= 0 && suggestions[activeIdx]) {
      e.preventDefault();
      onPick(suggestions[activeIdx]);
    } else if (e.key === "Escape") {
      setOpen(false);
      setActiveIdx(-1);
    }
  };

  const term = (word: string, Icon: typeof Clock) => (
    <button
      key={word}
      type="button"
      // mousedown, not click: the field must not lose focus and close the list first.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onSubmit(word)}
      className="sr-sug-item"
    >
      <Icon aria-hidden="true" />
      <span><b lang={langFor(word, locale) ?? undefined}>{word}</b></span>
    </button>
  );

  return (
    <div className="sr-find">
      <div ref={boxRef} className="sr-box-wrap">
        <form action={locale === "km" ? "/km/search" : "/search"} method="get" role="search" onSubmit={handleSubmit}>
          {[...params.entries()]
            .filter(([key]) => key !== "q" && key !== "page" && key !== "scope" && key !== "show")
            .map(([key, value]) => (
              <input key={`${key}=${value}`} type="hidden" name={key} value={value} />
            ))}
          <div className="sr-box focus-shell">
            <label className="sr-pick">
              <select name="scope" value={scope} onChange={(e) => onScope(e.target.value as Scope)} aria-label={t("scopeLabel")}>
                {SCOPE_IDS.map((id) => (
                  <option key={id} value={id}>{t(SCOPE_LABEL_KEY[id])}</option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </label>
            <input
              ref={inputRef}
              type="text"
              name="q"
              value={input}
              onChange={(e) => { setInput(e.target.value); setOpen(true); }}
              onFocus={() => { setFocused(true); setOpen(true); }}
              onBlur={() => setFocused(false)}
              onKeyDown={handleKeyDown}
              placeholder={t("placeholder")}
              aria-label={t("ariaLabel")}
              autoComplete="off"
              enterKeyHint="search"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={shown}
              aria-haspopup="listbox"
              aria-controls={shown ? "search-page-listbox" : undefined}
              aria-activedescendant={isListbox && shown && activeIdx >= 0 ? `search-suggestion-${activeIdx}` : undefined}
            />
            {!focused && !input && <kbd aria-hidden="true">/</kbd>}
            {input && (
              <button
                type="button"
                className="sr-icon"
                aria-label={t("clearInput")}
                onClick={() => { setInput(""); setOpen(true); inputRef.current?.focus(); }}
              >
                <X aria-hidden="true" />
              </button>
            )}
            <button
              type="submit"
              // Not disabled until hydrated: without JavaScript nothing would
              // ever enable it, and a disabled default button also blocks
              // submitting with Enter.
              disabled={hydrated && !input.trim()}
              aria-label={t("searchButton")}
              className="sr-solid"
            >
              <Search aria-hidden="true" />
              <span>{t("searchButton")}</span>
            </button>
          </div>
        </form>

        {shown && (
          <div
            id="search-page-listbox"
            role={isListbox ? "listbox" : undefined}
            aria-label={isListbox ? t("ariaLabel") : undefined}
            className="sr-sug"
          >
            {!typing ? (
              <>
                {recent.length > 0 && <p className="sr-sug-head">{t("suggestRecent")}</p>}
                {recent.slice(0, 4).map((word) => term(word, Clock))}
                {trending.length > 0 && <p className="sr-sug-head">{t("suggestTrending")}</p>}
                {trending.slice(0, 4).map((word) => term(word, TrendingUp))}
              </>
            ) : loading && suggestions.length === 0 ? (
              <p className="sr-sug-head">{t("suggestSearching")}</p>
            ) : suggestions.length === 0 ? (
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onSubmit(input.trim())} className="sr-sug-item">
                <Search aria-hidden="true" />
                <span><b>{t("suggestSearchAllFor", { query: input })}</b></span>
              </button>
            ) : (
              groupOrder.map((type) =>
                grouped[type]?.length ? (
                  <div key={type} role="group" aria-labelledby={`search-suggest-group-${type}`}>
                    <p id={`search-suggest-group-${type}`} role="presentation" className="sr-sug-head">
                      {t(GROUP_LABEL_KEY[type])}
                    </p>
                    {grouped[type].map((s) => {
                      const index = suggestions.indexOf(s);
                      const active = index === activeIdx;
                      return (
                        <button
                          key={index}
                          id={`search-suggestion-${index}`}
                          type="button"
                          role="option"
                          aria-selected={active}
                          tabIndex={-1}
                          onMouseEnter={() => setActiveIdx(index)}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => onPick(s)}
                          className="sr-sug-item"
                        >
                          {s.type === "author" || s.type === "category" ? (
                            <Search aria-hidden="true" />
                          ) : (
                            <Cover result={{ type: s.type, title: s.label, coverUrl: s.coverUrl ?? null }} />
                          )}
                          <span>
                            <b lang={langFor(s.label, locale) ?? undefined}><Marked text={s.label} query={input} /></b>
                            {"sub" in s && s.sub && <small>{s.sub}</small>}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null,
              )
            )}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}
