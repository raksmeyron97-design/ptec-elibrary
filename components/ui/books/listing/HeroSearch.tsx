"use client";

// components/ui/books/listing/HeroSearch.tsx
//
// The E-Books hero's search: a scope, a field, the `/` hint, one navy
// button — white, inside a frosted frame that turns gold while focused
// (listing-motion.css → .eb-search-frame).
//
// A real GET form to this listing, so it works before the app bundle arrives
// or without it: the browser submits `q` together with the hidden filters
// below, and the server renders the result. JavaScript ADDS three things:
//
//   - the scope. "Books" (the default) searches this listing and keeps its
//     filters, exactly as the old search bar did; All / Theses / Journals
//     open /search with that tab (`type=` is /search's own vocabulary,
//     lib/home/search-scopes.ts). Without JavaScript the scope stays Books;
//   - suggestions while typing (the same hook and endpoint as the old bar);
//   - the `/` shortcut. The header binds `/` to "go to /search"; on this
//     page the reader is already at a search field, so the key focuses it.
//     The listener runs in the CAPTURE phase and stops the event there, so
//     the header's bubbling listener never sees it — and the header is left
//     exactly as it is on every other page.

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { BookOpen, ChevronDown, Search } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { useBookSuggestions } from "@/components/ui/search/useBookSuggestions";
import { isKhmer } from "@/lib/home/layout";

export type HeroScope = "book" | "all" | "research" | "publication";
const SCOPES: HeroScope[] = ["book", "all", "research", "publication"];

export default function HeroSearch({
  action,
  initialQuery,
  hidden,
  labels,
  scopeLabels,
}: {
  /** Locale-prefixed listing path ("/books" or "/km/books"). */
  action: string;
  initialQuery?: string;
  /** The listing's other parameters, kept when a Books search is submitted. */
  hidden: Record<string, string>;
  labels: {
    field: string;
    placeholder: string;
    scope: string;
    submit: string;
    shortcut: string;
    suggestions: string;
  };
  scopeLabels: Record<HeroScope, string>;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [scope, setScope] = useState<HeroScope>("book");
  const listboxId = useId();
  const {
    query,
    setQuery,
    suggestions,
    open,
    setOpen,
    activeIdx,
    setActiveIdx,
    navigate,
    pickSuggestion,
  } = useBookSuggestions({ initialQuery: initialQuery ?? "", basePath: "/books" });

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      e.preventDefault();
      e.stopPropagation();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, []);

  const showList = scope === "book" && open && query.trim().length >= 2 && suggestions.length > 0;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const term = query.trim();
    if (scope === "book") {
      navigate(term);
      return;
    }
    setOpen(false);
    const qs = new URLSearchParams();
    if (term) qs.set("q", term);
    if (scope !== "all") qs.set("type", scope);
    const s = qs.toString();
    router.push(`/search${s ? `?${s}` : ""}`);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!showList) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === "Enter" && activeIdx >= 0) {
      e.preventDefault();
      pickSuggestion(suggestions[activeIdx]);
    }
  }

  return (
    <div className="relative">
      <form
        action={action}
        method="get"
        role="search"
        aria-label={labels.field}
        onSubmit={onSubmit}
        className="eb-search-frame"
      >
        {Object.entries(hidden).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <div className="flex h-14 items-center gap-1.5 rounded-[14px] bg-white pl-1.5 pr-1.5 shadow-[0_10px_30px_-12px_rgb(6_11_26/0.5)] sm:h-16 sm:gap-2 sm:pl-2">
          {/* Scope — a native select dressed as a pill: keyboard, screen
              reader and phone pickers all work with no code of ours. */}
          <label className="relative hidden h-11 shrink-0 items-center sm:flex sm:h-12">
            <span className="sr-only">{labels.scope}</span>
            <BookOpen aria-hidden className="pointer-events-none absolute left-3 size-4 text-blue-700" />
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as HeroScope)}
              className="focus-field h-full cursor-pointer appearance-none rounded-[10px] bg-blue-50 pl-9 pr-8 text-[15px] font-semibold text-blue-700 hover:bg-blue-100"
            >
              {SCOPES.map((s) => (
                <option key={s} value={s}>
                  {scopeLabels[s]}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 size-4 text-blue-700" />
          </label>

          <Search aria-hidden className="ml-2 size-[18px] shrink-0 text-slate-500 sm:ml-1" />
          <input
            ref={inputRef}
            name="q"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={onKeyDown}
            placeholder={labels.placeholder}
            aria-label={labels.field}
            role="combobox"
            aria-autocomplete="list"
            aria-haspopup="listbox"
            aria-expanded={showList}
            aria-controls={showList ? listboxId : undefined}
            aria-activedescendant={showList && activeIdx >= 0 ? `${listboxId}-${activeIdx}` : undefined}
            autoComplete="off"
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-base text-blue-950 placeholder:text-slate-500 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          <kbd
            aria-hidden
            title={labels.shortcut}
            className="mr-1 hidden h-7 min-w-7 items-center justify-center rounded-md border border-blue-200 px-1.5 font-mono text-[12px] text-slate-600 lg:inline-flex"
          >
            /
          </kbd>
          <button
            type="submit"
            className="eb-search-submit focus-field inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] bg-blue-700 px-4 text-[15px] font-semibold text-white hover:bg-plate sm:h-12 sm:px-5"
          >
            <Search aria-hidden className="size-4" />
            <span className="max-sm:sr-only">{labels.submit}</span>
          </button>
        </div>
      </form>

      {showList && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={labels.suggestions}
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-[14px] border border-divider bg-bg-surface p-1.5 shadow-[0_18px_40px_-12px_rgb(6_11_26/0.45)]"
        >
          {suggestions.map((s, i) => (
            <li
              key={`${s.type}-${s.label}-${i}`}
              id={`${listboxId}-${i}`}
              role="option"
              aria-selected={i === activeIdx}
              onMouseDown={(e) => {
                e.preventDefault();
                pickSuggestion(s);
              }}
              onMouseEnter={() => setActiveIdx(i)}
              className={`cursor-pointer rounded-[10px] px-3 py-2.5 text-[15px] text-text-heading ${
                i === activeIdx ? "bg-surface-brand-soft text-brand" : ""
              }`}
            >
              <span lang={isKhmer(s.label) ? "km" : undefined} className={isKhmer(s.label) ? "font-kh leading-[1.75]" : ""}>
                {s.label}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
