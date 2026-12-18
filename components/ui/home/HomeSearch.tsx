"use client";

// components/ui/home/HomeSearch.tsx
//
// The hero's search: a scope, a field, one navy button — and the popular
// terms under it.
//
// A real GET form to /search (next/form), so it works before the app bundle
// arrives, or if it never does: the browser submits `q` and `type` itself and
// /search renders the first page on the server (Phase 9.3). Once hydrated,
// next/form turns the same submit into a client navigation. JavaScript only
// ADDS things: the `/` shortcut, recording the term in recent searches (the
// header's suggestions read them), and popular terms that follow the scope.
//
// Labels arrive as props from the server component: the homepage's copy
// lives in the server-only `homePage` namespace, which never ships to the
// client provider.

import { useEffect, useRef, useState } from "react";
import Form from "next/form";
import { Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { pushRecentSearch } from "./SearchSuggestions";
import { SCOPES, type ScopeId } from "@/lib/home/search-scopes";

/** A trending term in Khmer script gets `lang="km"` and the Khmer face. */
const KHMER = /[\u1780-\u17FF]/;

export default function HomeSearch({
  action,
  labels,
  scopeLabels,
  popular,
}: {
  /** Locale-prefixed /search ("/search" or "/km/search"). */
  action: string;
  labels: {
    field: string;
    placeholder: string;
    scope: string;
    submit: string;
    popular: string;
    /** "Search for {term}", with {term} already a placeholder the island fills. */
    popularTerm: string;
  };
  scopeLabels: Record<ScopeId, string>;
  popular: string[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [scope, setScope] = useState<ScopeId>("all");

  // `/` focuses the field — unless the reader is already typing somewhere, or
  // is on a <select>, where printable keys are typeahead.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((document.activeElement as HTMLElement | null)?.isContentEditable) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const termHref = (term: string) => {
    const qs = new URLSearchParams({ q: term });
    if (scope !== "all") qs.set("type", scope);
    return `/search?${qs.toString()}`;
  };

  return (
    <>
      <Form
        action={action}
        prefetch={false}
        role="search"
        aria-label={labels.field}
        onSubmit={(e) => {
          const term = inputRef.current?.value.trim() ?? "";
          if (!term) {
            e.preventDefault();
            inputRef.current?.focus();
            return;
          }
          pushRecentSearch(term);
        }}
        className="hm-search mt-8 flex h-14 items-center rounded-xl bg-bg-surface pl-1.5 pr-1.5 text-text-heading ring-1 ring-white/15 shadow-[0_12px_40px_rgb(6_11_26/0.35)] sm:h-16 sm:pr-2 lg:mt-9"
      >
        <label htmlFor="home-search-scope" className="sr-only">
          {labels.scope}
        </label>
        {/* Explicit width: a bare <select> sizes to its longest option
            ("Physical library"), which took half the field on a phone. */}
        <select
          id="home-search-scope"
          name="type"
          value={scope}
          onChange={(e) => setScope(e.target.value as ScopeId)}
          className="h-11 w-[100px] shrink-0 cursor-pointer truncate rounded-lg border-0 bg-transparent px-2 text-base font-semibold text-brand sm:h-12 sm:w-auto sm:max-w-[170px] sm:px-2.5 sm:text-[15px]"
        >
          {SCOPES.map((s) => (
            <option key={s.id} value={s.id}>
              {scopeLabels[s.id]}
            </option>
          ))}
        </select>
        <span aria-hidden className="h-7 w-px shrink-0 bg-divider" />
        <Search aria-hidden className="mx-3 hidden size-5 shrink-0 text-text-muted sm:block" />
        <input
          ref={inputRef}
          type="search"
          name="q"
          required
          aria-label={labels.field}
          placeholder={labels.placeholder}
          enterKeyHint="search"
          // 16px on a phone, or iOS zooms the page into the field. No outline
          // of its own: the form draws the gold ring (.hm-search) — one indicator.
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-base text-text-heading outline-none placeholder:text-text-muted sm:px-0 sm:text-[17px] [&::-webkit-search-cancel-button]:appearance-none"
        />
        <button
          type="submit"
          className="hm-btn inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand px-4 text-[15px] font-semibold text-brand-contrast hover:bg-brand-hover sm:h-12 sm:px-6 sm:text-base"
        >
          <Search aria-hidden className="size-[18px] sm:hidden" />
          <span className="max-sm:sr-only">{labels.submit}</span>
        </button>
      </Form>

      {popular.length > 0 && (
        <div className="mt-[18px] flex flex-wrap items-center gap-x-[18px] gap-y-0 text-[14px] text-white/80 sm:gap-y-2">
          <span>{labels.popular}</span>
          {popular.map((term) => (
            <Link
              key={term}
              // Follows the chosen scope, like the field: a term that ignored
              // it would silently widen the search the reader just narrowed.
              href={termHref(term)}
              // Five different results pages, each ~40 KB to prefetch, for a
              // click that lands on at most one of them.
              prefetch={false}
              onClick={() => pushRecentSearch(term)}
              aria-label={labels.popularTerm.replace("{term}", term)}
              className="inline-flex min-h-11 items-center text-white underline decoration-white/35 underline-offset-4 hover:decoration-white sm:min-h-0"
            >
              {KHMER.test(term) ? (
                <span lang="km" className="font-kh">
                  {term}
                </span>
              ) : (
                term
              )}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
