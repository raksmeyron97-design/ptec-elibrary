"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { LayoutGrid, List, SlidersHorizontal, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { plusJakarta } from "@/app/fonts";
import GlassSheet from "@/components/ui/glass/GlassSheet";
import AssistantIcon from "@/components/ui/assistant/AssistantIcon";
import { openLibraryAssistant } from "@/lib/ask/open";
import type { NativeSearchResponse, SearchResult, SearchCounts, SearchResultType, PageHit } from "@/app/api/search/native/route";
import { useBookSuggestions } from "@/components/ui/search/useBookSuggestions";
import SearchAdvancedModal from "@/components/ui/search/SearchAdvancedModal";
import { langFor } from "@/lib/i18n/script";
import { useGlidingMarker } from "@/lib/motion/use-gliding-marker";
import { isSubjectClass } from "@/lib/search/subject-class";
import {
  FACET_DIMENSIONS,
  FACET_PARAM_KEYS,
  parseFacetSelections,
  parseYearRange,
  toggleListParam,
  type FacetDimension,
  type SearchFacetCounts,
} from "@/lib/search/facets";
import {
  readRecentSearches,
  pushRecentSearch,
  removeRecentSearch,
  clearRecentSearches,
} from "@/lib/recent-searches";
import { availabilityOf, badgeOf, languageOf, resultKey, trackSearchClick } from "./result-display";
import ResultRow, { type PickResult } from "./ResultRow";
import ResultPreview from "./ResultPreview";
import RollingCount from "./RollingCount";
import { SavedBooksProvider } from "./SaveResult";
import SearchFacets from "./SearchFacets";
import SearchField, { type Scope } from "./SearchField";
import SearchTabs, { type SearchTab } from "./SearchTabs";
import InsideDocuments from "./InsideDocuments";
import { NothingFound, NothingWithFilters, SearchIdle } from "./SearchEmpty";
import { BarBones, FacetBones, ListBones, PreviewBones, RelatedBones } from "./SearchBones";
import { ResultsTools, SortSelect } from "./ResultsTools";
import { useCoverFlight, useResultsMotion } from "./use-results-motion";

const SUGGESTIONS = [
  "ភាសាខ្មែរ",
  "Mathematics",
  "Teaching methods",
  "Child development",
  "ការអប់រំ",
  "Pedagogy",
];

type ActiveType = "all" | SearchResultType;

const TAB_IDS: ActiveType[] = ["all", "book", "research", "publication", "catalog", "learning_path", "post"];
const TAB_LABEL_KEY = {
  all: "tabAll",
  book: "tabBooks",
  research: "tabTheses",
  publication: "tabPublications",
  catalog: "tabCatalog",
  learning_path: "tabLearningPaths",
  post: "tabPosts",
} as const satisfies Record<ActiveType, string>;

const DIGITAL_TYPE_IDS: SearchResultType[] = ["book", "research", "publication", "learning_path", "post"];

/** Which words name a leg the route could not search (`partial`). */
const PARTIAL_LABEL: Record<string, string> = {
  book: "tabBooks",
  research: "tabTheses",
  publication: "tabPublications",
  catalog: "tabCatalog",
  learning_path: "tabLearningPaths",
  post: "tabPosts",
  pagehits: "partialPageText",
};

/**
 * What the server already did about the first page (Phase 9.3,
 * docs/UNIFIED-DISCOVERY.md; the page's `firstPage()`):
 *  • `pending` — this instance is the Suspense fallback while the server
 *    searches; it shows the search running and never fetches.
 *  • `served` — the first page, rendered into the HTML; the client does not
 *    fetch it again.
 *  • `failed` — the server tried and could not (rate limit, invalid query, an
 *    error); the reader is told so, exactly as a failed fetch would.
 * `null` is every other case — no query, or a client-side navigation — and
 * the client searches through /api/search/native as it always has.
 */
export type InitialSearch =
  | { state: "pending" }
  | { state: "served"; response: NativeSearchResponse }
  | { state: "failed" };

type SearchPageClientProps = {
  departments: string[];
  languages: string[];
  categories: string[];
  initial?: InitialSearch | null;
};

const searchHref = (next: URLSearchParams) => `/search?${next.toString()}`;

const DESKTOP_QUERY = "(min-width: 1024px)";
const subscribeDesktop = (onChange: () => void) => {
  const list = window.matchMedia(DESKTOP_QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
};

/**
 * Where the facets render: a sidebar from lg, a bottom sheet below it — and,
 * in the server HTML and the hydration render, "css": the sidebar markup,
 * shown from lg by a breakpoint. Server-rendered facets (9.3) cannot wait for
 * a media query, or the results would stand in the sidebar's 240px column
 * until hydration. ONE store for both answers, so "hydrated" and "which
 * placement" can never be read from two different renders.
 */
function useFacetPlacement(): "css" | "sidebar" | "sheet" {
  return useSyncExternalStore(
    subscribeDesktop,
    () => (window.matchMedia(DESKTOP_QUERY).matches ? "sidebar" : "sheet"),
    () => "css",
  );
}

/**
 * Which library a search covers (Phase 9.2, docs/UNIFIED-DISCOVERY.md). The
 * Physical library IS the catalogue tab (`type=catalog`), so an old link to it
 * lands in the right place; the other type tabs narrow the Digital library.
 */
function scopeOf(params: { get: (key: string) => string | null }): Scope {
  const type = params.get("type");
  if (type === "catalog" || params.get("scope") === "physical") return "physical";
  return params.get("scope") === "digital" || (DIGITAL_TYPE_IDS as (string | null)[]).includes(type) ? "digital" : "all";
}

/** From here the preview has a column of its own (search.css); below it, a sheet. */
const PREVIEW_COLUMN = "(min-width: 77.5rem)";
const hasPreviewColumn = () => window.matchMedia(PREVIEW_COLUMN).matches;

/** What the tab counts depend on: the search, whichever tab or order it is seen in. */
function tabKeyOf(searchKey: string): string {
  const key = new URLSearchParams(searchKey);
  for (const name of ["type", "scope", "sort", "page"]) key.delete(name);
  return key.toString();
}

/** Searches near this one: the keywords its results share most. */
function relatedTerms(results: SearchResult[], query: string, subjects: string[]): string[] {
  const seen = new Map<string, { term: string; count: number }>();
  for (const result of results) {
    for (const term of result.keywords ?? []) {
      const key = term.trim().toLowerCase();
      if (!key || key === query.trim().toLowerCase() || key.length > 25) continue;
      const entry = seen.get(key);
      if (entry) entry.count += 1;
      else seen.set(key, { term: term.trim(), count: 1 });
    }
  }
  const terms = [...seen.values()].sort((a, b) => b.count - a.count).map((entry) => entry.term);
  return (terms.length > 0 ? terms : subjects.filter((s) => s.length <= 25 && s !== query)).slice(0, 5);
}

// ── "Ask the library" ─────────────────────────────────────────────────────────
// The search results' door to the assistant. Not an <article> — the result
// count on this page is `article` elements (e2e/search-facets.spec.ts) — and
// the query only PRE-FILLS the assistant: sending spends the reader's quota.
function AskLibraryCard({ query }: { query: string }) {
  const t = useTranslations("search");
  const tAsk = useTranslations("ask");
  return (
    <section data-testid="search-ask-library" className="sr-ask">
      <h2 className="font-record">{t("askTitle", { query })}</h2>
      <p>{t("askBody")}</p>
      <button type="button" onClick={() => openLibraryAssistant({ prompt: query })}>
        <AssistantIcon />
        {tAsk("open")}
      </button>
    </section>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────
export default function SearchPageClient({ departments, languages, categories, initial = null }: SearchPageClientProps) {
  const t = useTranslations("search");
  const tNav = useTranslations("nav");
  const locale = useLocale();
  // Where the facets live: a sidebar from lg (the grid's own breakpoint), a
  // bottom sheet below it. See the results region.
  const facetPlacement = useFacetPlacement();
  const hydrated = facetPlacement !== "css";
  const params = useSearchParams();
  const router = useRouter();
  const q = params.get("q") ?? "";
  // The first page, when the server rendered it (9.3). Every piece of state
  // below starts from it, so the hydration render IS the server render.
  const served = initial?.state === "served" ? initial.response : null;
  const pendingOnServer = initial?.state === "pending";

  const field = useBookSuggestions({ initialQuery: q, basePath: "/search" });
  const { setQuery: setInput, open: suggestOpen, setOpen: setSuggestOpen } = field;

  // `show=inside` picks which part of ONE answer is on screen, so it is not
  // part of the search: switching to it and back never searches again.
  const committedKey = params.toString();
  const searchKey = useMemo(() => {
    const key = new URLSearchParams(committedKey);
    key.delete("show");
    return key.toString();
  }, [committedKey]);

  // The type tab lives in the URL (shareable, back-button safe), like q and the facets.
  const typeParam = params.get("type") ?? "all";
  const activeType: ActiveType = (TAB_IDS as string[]).includes(typeParam) ? (typeParam as ActiveType) : "all";
  const activeScope = scopeOf(params);
  // What the API is asked for: the Physical library is the catalogue tab.
  const effectiveType: ActiveType = activeScope === "physical" ? "catalog" : activeType;

  const [loading, setLoading] = useState(pendingOnServer && q.trim() !== "");
  const [loadingMore, setLoadingMore] = useState(false);
  const [results, setResults] = useState<SearchResult[] | null>(served?.results ?? null);
  // The search the list on screen answers: it stays up, dimmed, until the next one is here.
  const askedKey = `${q}|${effectiveType}|${searchKey}`;
  const [{ q: answered, key: answeredKey }, setAnswered] = useState({ q, key: askedKey });
  const [counts, setCounts] = useState<SearchCounts | null>(served?.counts ?? null);
  // The last answer that ran EVERY collection, and the search it belongs to:
  // a type tab's own answer counts only its type, and the other tabs keep
  // these counts rather than showing a 0 nobody checked.
  const [blended, setBlended] = useState<{ key: string; counts: SearchCounts; inside: number } | null>(
    served && effectiveType === "all" ? { key: tabKeyOf(searchKey), counts: served.counts, inside: served.pageHits?.length ?? 0 } : null,
  );
  const [facetCounts, setFacetCounts] = useState<SearchFacetCounts | null>(served?.facetCounts ?? null);
  const [withoutYear, setWithoutYear] = useState(served?.withoutYear ?? 0);
  const [mobileFacetsOpen, setMobileFacetsOpen] = useState(false);
  const closeFacets = useCallback(() => setMobileFacetsOpen(false), []);
  // A served ?page=N (a reader without JavaScript following Load more) is
  // where Load more continues from.
  const [page, setPage] = useState(served?.page ?? 1);
  const [hasMore, setHasMore] = useState(served?.hasMore ?? false);
  const [fuzzy, setFuzzy] = useState(served?.fuzzy ?? false);
  const [pageHits, setPageHits] = useState<PageHit[]>(served?.pageHits ?? []);
  const [error, setError] = useState<string | null>(initial?.state === "failed" ? t("errorGeneric") : null);
  // Legs the route could not search (lib/search/budgets.ts) — said, never shown as zero.
  const [partial, setPartial] = useState<string[]>(served?.partial ?? []);
  const [physicalLive, setPhysicalLive] = useState(served?.physical?.availabilityLive === true);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [trending, setTrending] = useState<string[]>([]);
  const [popularSearches, setPopularSearches] = useState<string[]>([]);
  const [relatedSubjects, setRelatedSubjects] = useState<string[]>(served?.relatedSubjects ?? []);
  const [popularResources, setPopularResources] = useState<SearchResult[]>(served?.popularResources ?? []);
  const [view, setView] = useState<"list" | "covers">("list");
  const [picked, setPicked] = useState<{ key: string; cite: boolean } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const closePreview = useCallback(() => setPreviewOpen(false), []);

  const abortRef = useRef<AbortController | null>(null);
  const fetchedTrending = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLElement>(null);

  // A control answers at once: the address it leads to is assumed while the
  // router gets there, so a tick, a chip or a tab never waits for the network
  // and a second click builds on the first.
  const [navigating, startTransition] = useTransition();
  const [paramsKey, assumeParams] = useOptimistic(committedKey);
  const assumed = new URLSearchParams(paramsKey);

  // "Load more" APPENDS the next page — it used to replace the list with it.
  // A deeper page is only ever appended to the list it continues: if anything
  // else changed (query, filters, back/forward) the search starts over at 1.
  const listKeyRef = useRef<string | null>(served ? `${q}|${effectiveType}|${searchKey}` : null);
  // The one search the server already answered (served or failed), keyed like
  // the effect below. It stands until the search changes, and not a render
  // longer: Back to this URL later must fetch, because by then the list on
  // screen belongs to whatever came in between.
  const servedKeyRef = useRef<string | null>(
    initial && !pendingOnServer ? `${q}|${effectiveType}|${searchKey}#${served?.page ?? 1}` : null,
  );

  // Sync input with URL param (e.g. back/forward navigation, recent-chip clicks)
  useEffect(() => { setInput(q); }, [q, setInput]);

  // A new query needs no pagination reset of its own: runSearch() starts any
  // search that is not continuing the list on screen over at page 1.

  // Persist to recent searches only when the committed query (URL param)
  // changes — not on every tab/page/filter refetch, which polluted recents
  // with duplicates.
  useEffect(() => {
    if (q.trim()) setRecentSearches(pushRecentSearch(q));
  }, [q]);

  // Load recent searches (client-only)
  useEffect(() => {
    setRecentSearches(readRecentSearches());
  }, []);

  // Popular searches — the actual top queries by all visitors (falls back to
  // a curated list below when the site has no search history yet)
  useEffect(() => {
    fetch("/api/search/popular")
      .then((res) => res.json())
      .then((data) => { if (Array.isArray(data) && data.length > 0) setPopularSearches(data); })
      .catch(() => {});
  }, []);

  // Fetch trending terms once, the first time the suggestions dropdown opens
  useEffect(() => {
    if (!suggestOpen || fetchedTrending.current) return;
    fetchedTrending.current = true;
    fetch("/api/departments/trending")
      .then((res) => res.json())
      .then((data) => { if (Array.isArray(data) && data.length > 0) setTrending(data); })
      .catch(() => {});
  }, [suggestOpen]);

  // Advanced-search filters — derived straight from the URL, same as `q`.
  // Facet dimensions (subject/lang/year/availability) are multi-select and
  // parsed separately below.
  const filter = (key: string) => assumed.get(key) ?? "";
  const advanced = [
    ["author", t("advFieldAuthor")],
    ["advisor", t("advFieldAdvisor")],
    ["isbn", t("advFieldIsbn")],
    ["publisher", t("advFieldPublisher")],
    ["dept", t("advFieldDepartment")],
    ["program", t("advFieldProgram")],
    ["cohort", t("advFieldCohort")],
    ["format", t("advFieldFormat")],
    ["views", t("advFieldViews")],
    ["downloads", t("advFieldDownloads")],
    ["rating", t("advFieldRating")],
  ] as const;
  const sort = assumed.get("sort") ?? "relevance";

  const selections = parseFacetSelections((key) => assumed.get(key));
  const selectedFacetCount = FACET_DIMENSIONS.reduce((sum, dim) => sum + selections[dim].length, 0);
  const activeFilterCount = advanced.filter(([key]) => filter(key)).length + selectedFacetCount;

  // Run search whenever q, activeType, page, or the URL filter state changes
  const runSearch = useCallback(
    async (query: string, type: ActiveType, pg: number) => {
      const listKey = `${query}|${type}|${searchKey}`;
      const appending = pg > 1 && listKeyRef.current === listKey;
      if (pg > 1 && !appending) {
        setPage(1); // the effect runs again for page 1
        return;
      }
      listKeyRef.current = listKey;
      if (!query) {
        setResults(null);
        setCounts(null);
        setFacetCounts(null);
        setFuzzy(false);
        setPageHits([]);
        setRelatedSubjects([]);
        setPopularResources([]);
        setPartial([]);
        setLoading(false);
        return;
      }

      abortRef.current?.abort();
      abortRef.current = new AbortController();

      if (appending) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const url = new URL("/api/search/native", window.location.origin);
        // Forward the page URL's committed state wholesale — it is the single
        // source of truth for filters, facets, and sort.
        for (const [key, value] of new URLSearchParams(searchKey)) url.searchParams.set(key, value);
        url.searchParams.set("q", query);
        url.searchParams.set("type", type);
        url.searchParams.set("page", String(pg));

        const res = await fetch(url.toString(), { signal: abortRef.current.signal });
        if (!res.ok) throw new Error("Search failed");

        const data = await res.json();
        const incoming: SearchResult[] = data.results ?? [];
        setResults((previous) => {
          if (!appending || !previous) return incoming;
          const seen = new Set(previous.map((r) => `${r.type}:${r.id}`));
          return [...previous, ...incoming.filter((r) => !seen.has(`${r.type}:${r.id}`))];
        });
        setAnswered({ q: query, key: listKey });
        setCounts(data.counts ?? null);
        if (type === "all") setBlended({ key: tabKeyOf(searchKey), counts: data.counts, inside: data.pageHits?.length ?? 0 });
        setFacetCounts(data.facetCounts ?? null);
        setHasMore(data.hasMore ?? false);
        setFuzzy(data.fuzzy ?? false);
        setPageHits(data.pageHits ?? []);
        setWithoutYear(data.withoutYear ?? 0);
        setRelatedSubjects(data.relatedSubjects ?? []);
        setPopularResources(data.popularResources ?? []);
        setPartial(Array.isArray(data.partial) ? data.partial : []);
        setPhysicalLive(data.physical?.availabilityLive === true);
        setLoading(false);
        setLoadingMore(false);
      } catch (err: unknown) {
        if ((err as Error)?.name === "AbortError") return;
        setError(t("errorGeneric"));
        // A list that answers another search must not stand under the error.
        if (!appending) setResults(null);
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [t, searchKey],
  );

  useEffect(() => {
    // The fallback shown while the server searches never fetches: the real
    // page replaces it with the answer.
    if (pendingOnServer) return;
    const key = `${q}|${effectiveType}|${searchKey}#${page}`;
    if (servedKeyRef.current === key) return;
    servedKeyRef.current = null;
    runSearch(q, effectiveType, page);
  }, [q, effectiveType, page, searchKey, pendingOnServer, runSearch]);

  /**
   * The URL a control leads to: the current search with one change, back at
   * its first page. A `page` in the address only ever comes from a reader
   * without JavaScript following Load more; carried into a new search it
   * would start that search deep in its results.
   */
  const nextParams = () => {
    const next = new URLSearchParams(paramsKey);
    next.delete("page");
    return next;
  };

  const go = (next: URLSearchParams, options?: { scroll?: boolean }) => {
    setPage(1);
    startTransition(() => {
      assumeParams(next.toString());
      router.push(searchHref(next), options);
    });
  };
  /** A filter works on the list in view: the reader stays where they are. */
  const refine = (next: URLSearchParams) => go(next, { scroll: false });

  const toggleFacet = (dim: FacetDimension, value: string) => {
    const key = FACET_PARAM_KEYS[dim];
    const next = nextParams();
    const current = dim === "subjects" ? (next.get("subject") ?? next.get("category")) : next.get(key);
    const merged = toggleListParam(current, value);
    if (merged) next.set(key, merged);
    else next.delete(key);
    if (dim === "subjects") next.delete("category");
    refine(next);
  };

  const setParam = (key: string, value: string | null) => {
    const next = nextParams();
    if (value) next.set(key, value);
    else next.delete(key);
    refine(next);
  };

  const clearFilters = () => {
    const next = nextParams();
    for (const key of [
      "types", "class", "lang", "subject", "category", "dept", "author", "advisor", "program",
      "cohort", "year", "format", "availability", "views", "downloads", "rating",
      "isbn", "publisher",
    ]) {
      next.delete(key);
    }
    refine(next);
  };

  const handleSearch = (term: string) => {
    setSuggestOpen(false);
    if (term === q) {
      runSearch(term, effectiveType, 1);
      return;
    }
    const next = nextParams();
    next.set("q", term);
    next.delete("show");
    setInput(term);
    go(next);
  };

  /** A type tab narrows the Digital library; it keeps a scope only while that is the one it is in. */
  const typeHref = (type: ActiveType) => {
    const next = nextParams();
    next.delete("show");
    if (next.get("scope") !== "digital") next.delete("scope");
    if (type === "all") next.delete("type");
    else next.set("type", type);
    return searchHref(next);
  };

  const scopeHref = (scope: Scope) => {
    const next = nextParams();
    next.delete("type");
    next.delete("show");
    if (scope === "all") next.delete("scope");
    else next.set("scope", scope);
    return searchHref(next);
  };

  /** The passages come with the blended answer, so this tab belongs to All. */
  const insideHref = () => {
    const next = nextParams();
    next.delete("type");
    if (next.get("scope") !== "digital") next.delete("scope");
    next.set("show", "inside");
    return searchHref(next);
  };

  /** Load more's address: what a reader without JavaScript follows. */
  const nextPageHref = () => {
    const next = nextParams();
    next.set("page", String(page + 1));
    return searchHref(next);
  };

  // ── What is on screen ───────────────────────────────────────────────────
  const hasResults = results !== null && results.length > 0;
  // Nothing to show yet: the first answer is on its way, so its shape stands in.
  const waiting = q !== "" && results === null && !error;
  // The next answer is on its way: the list stays, dimmed. Compared by key as
  // well, because there is a render between the address changing and the
  // effect that starts the fetch.
  const refreshing = !waiting && (navigating || loading || (hasResults && !error && answeredKey !== askedKey));
  // Page hits count as results too — a term found only inside PDF body text
  // must not render the "no results" dead-end.
  const noResults = results !== null && results.length === 0 && pageHits.length === 0;

  // Which tabs render "found inside". This must agree with the tabs the API
  // returns page hits FOR (`isPageBearing` in lib/search/native-search.ts,
  // page 1 only) — a tab missing here drops hits the server already paid to
  // fetch, and a tab added here without the server change renders nothing.
  // Theses and publications are supported server-side and can join by being
  // listed here.
  const showsPageHits = effectiveType === "all" || effectiveType === "book";
  const insideOnly = params.get("show") === "inside" && effectiveType === "all" && pageHits.length > 0;

  // The case full-text search exists for: the catalogue record matched nothing,
  // but the words are inside the documents. Without this the page rendered an
  // empty results area with the page hits stranded underneath it, which reads
  // as "nothing found" — the opposite of what happened.
  const onlyInside = results !== null && results.length === 0 && pageHits.length > 0 && showsPageHits;

  const listed = hasResults && !insideOnly;
  const total = counts?.total ?? 0;

  const hasFacetValues =
    // `?.`: an answer from before a dimension existed (a cached one, a test
    // fixture) does not carry it, and must not take the page down.
    facetCounts !== null && FACET_DIMENSIONS.some((dim) => (facetCounts[dim]?.length ?? 0) > 0);
  // With filters on, the panel stays even when they leave nothing: it is the way back.
  const showFacets = hasFacetValues && !insideOnly && (hasResults || activeFilterCount > 0);

  // ── The tabs ────────────────────────────────────────────────────────────
  const assumedScope = scopeOf(assumed);
  const assumedType = (TAB_IDS as string[]).includes(assumed.get("type") ?? "") ? (assumed.get("type") as ActiveType) : "all";
  const activeTab =
    assumedScope === "physical" ? "catalog" : assumed.get("show") === "inside" && assumedType === "all" && (insideOnly || navigating) ? "inside" : assumedType;

  /** A tab's count — from a blended answer to this search, or the tab's own. */
  const everyLeg = blended?.key === tabKeyOf(searchKey) ? blended : null;
  const countOf = (type: ActiveType): number | null => {
    if (waiting) return null;
    if (type === effectiveType && counts) return counts.total;
    if (!everyLeg) return null;
    if (type !== "all") return everyLeg.counts[type] ?? 0;
    const digital = DIGITAL_TYPE_IDS.reduce((sum, id) => sum + (everyLeg.counts[id] ?? 0), 0);
    return params.get("scope") === "digital" ? digital : digital + (everyLeg.counts.catalog ?? 0);
  };

  const follow = (href: string) => () => go(new URLSearchParams(href.split("?")[1]));
  const tabs: SearchTab[] = [
    ...TAB_IDS.map((tabId) => {
      const href = tabId === "catalog" ? scopeHref("physical") : typeHref(tabId);
      return { id: tabId as string, label: t(TAB_LABEL_KEY[tabId]), href, count: countOf(tabId), onNavigate: follow(href) };
    }),
    { id: "inside", label: t("tabInside"), href: insideHref(), count: waiting ? null : everyLeg?.inside ?? null, onNavigate: follow(insideHref()) },
  ];

  // ── The preview ─────────────────────────────────────────────────────────
  const selected = listed ? results.find((r) => resultKey(r) === picked?.key) ?? results[0] : null;
  const selectedKey = selected ? resultKey(selected) : null;
  const citing = picked !== null && picked.key === selectedKey && picked.cite;

  const launchCover = useCoverFlight(previewRef, selectedKey);
  const pick = useCallback<PickResult>((result, { cite = false, from } = {}) => {
    const key = resultKey(result);
    if (hasPreviewColumn()) launchCover(key, from);
    else setPreviewOpen(true);
    setPicked({ key, cite });
  }, [launchCover]);
  const toggleCite = () => {
    if (!selected) return;
    if (!citing) trackSearchClick(selected, answered, "cite");
    setPicked({ key: resultKey(selected), cite: !citing });
  };

  useResultsMotion(listRef, results, view);
  useGlidingMarker(listRef, selectedKey ?? "", view === "list");

  // ↑ and ↓ walk the list into the preview — only once the reader is working
  // in the list. Anywhere else the arrows scroll the page, as they always do.
  const inListRef = useRef(false);
  useEffect(() => {
    const onPlace = (e: Event) => {
      const target = e.target as Node;
      // A click on a row's plain text focuses <main> around it (tabindex -1);
      // that says nothing about where the reader is.
      if (e.type === "focusin" && listRef.current && target.contains(listRef.current)) return;
      inListRef.current = Boolean(listRef.current?.contains(target) || previewRef.current?.contains(target));
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (e.defaultPrevented || !inListRef.current || !results || !selectedKey || !hasPreviewColumn()) return;
      const next = results[results.findIndex((r) => resultKey(r) === selectedKey) + (e.key === "ArrowDown" ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      setPicked({ key: resultKey(next), cite: false });
      listRef.current
        ?.querySelector(`[data-item="${CSS.escape(resultKey(next))}"]`)
        ?.scrollIntoView({ block: "nearest" });
    };
    document.addEventListener("pointerdown", onPlace);
    document.addEventListener("focusin", onPlace);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPlace);
      document.removeEventListener("focusin", onPlace);
      document.removeEventListener("keydown", onKey);
    };
  }, [results, selectedKey]);

  const related = useMemo(() => relatedTerms(results ?? [], answered, relatedSubjects), [results, answered, relatedSubjects]);

  const chips = [
    ...FACET_DIMENSIONS.flatMap((dim) =>
      selections[dim].map((value) => ({
        key: `${dim}:${value}`,
        label:
          dim === "types" ? ((TAB_IDS as string[]).includes(value) ? t(TAB_LABEL_KEY[value as ActiveType]) : value)
          : dim === "classes" ? (isSubjectClass(value) ? t(`subjectClass.${value}`) : value)
          : dim === "langs" ? languageOf(value, t)
          : dim === "availability" ? availabilityOf(value, t)
          : dim === "years" ? parseYearRange(value)?.join("–") ?? value
          : value,
        remove: () => toggleFacet(dim, value),
      })),
    ),
    ...advanced.flatMap(([key, label]) =>
      filter(key) ? [{ key, label: `${label}: ${filter(key)}`, remove: () => setParam(key, null) }] : [],
    ),
  ];

  const facets = (variant: "panel" | "sheet") =>
    facetCounts && (
      <SearchFacets
        facetCounts={facetCounts}
        selections={selections}
        withoutYear={withoutYear}
        showYears={activeScope !== "physical"}
        selectedCount={activeFilterCount}
        onToggle={toggleFacet}
        onYears={(value) => setParam("year", value)}
        onClearAll={clearFilters}
        variant={variant}
      />
    );
  const sortSelect = <SortSelect value={sort} onChange={(value) => setParam("sort", value === "relevance" ? null : value)} />;
  const sheetClass = `${plusJakarta.variable} font-ui`;

  return (
    <SavedBooksProvider results={results}>
      <div className="sr-band" data-busy={refreshing || loading || undefined}>
        <div className="page-container">
          <SearchField
            field={field}
            hydrated={hydrated}
            params={params}
            scope={assumedScope}
            onScope={(scope) => go(new URLSearchParams(scopeHref(scope).split("?")[1]))}
            onSubmit={handleSearch}
            onPick={field.pickSuggestion}
            recent={recentSearches}
            trending={trending}
          >
            <SearchAdvancedModal
              physicalAvailabilityLive={physicalLive}
              currentQ={q}
              currentAuthor={filter("author")}
              currentAdvisor={filter("advisor")}
              currentIsbn={filter("isbn")}
              currentPublisher={filter("publisher")}
              currentSubject={selections.subjects[0] ?? ""}
              currentLanguage={selections.langs[0] ?? ""}
              currentDepartment={filter("dept")}
              currentProgram={filter("program")}
              currentCohort={filter("cohort")}
              currentYear={selections.years[0] ?? ""}
              currentFormat={filter("format")}
              currentAvailability={selections.availability[0] ?? ""}
              currentViews={filter("views")}
              currentDownloads={filter("downloads")}
              currentRating={filter("rating")}
              categories={categories}
              languages={languages}
              departments={departments}
              triggerClassName="sr-adv"
            />
          </SearchField>
          {q && <SearchTabs label={t("scopeLabel")} tabs={tabs} active={activeTab} live={hydrated} waiting={waiting} />}
        </div>
        <div className="sr-progress" aria-hidden="true" />
      </div>

      {/* Announce search lifecycle to screen readers: searching → N results
          (or fuzzy fallback / error). Counts matter — "results for X" alone
          doesn't tell a non-sighted user whether anything was found. */}
      <div className="sr-only" role="status" aria-live="polite">
        {q
          ? loading
            ? `${t("searchingFor")} ${q}`
            : error
              ? t("errorGeneric")
              : fuzzy
                ? t("fuzzyNotice", { query: q })
                : counts
                  ? t("resultsAnnouncement", { count: counts.total, query: q })
                  : `${t("resultsFor")} ${q}`
          : ""}
      </div>

      <div className="sr-main">
        {!q ? (
          <div className="page-container sr-idle">
            <SearchIdle
              recent={recentSearches}
              terms={popularSearches.length > 0 ? popularSearches : SUGGESTIONS}
              onRemove={(term) => setRecentSearches(removeRecentSearch(term))}
              onClear={() => { clearRecentSearches(); setRecentSearches([]); }}
            />
          </div>
        ) : (
          <div className="page-container sr-cols" data-wide={(!waiting && !showFacets) || undefined}>
            {/* Facets: a sidebar from lg, a bottom sheet below it — and only
                ever ONE SearchFacets instance, chosen by media query rather
                than hidden by CSS, so each checkbox exists once (the e2e spec
                addresses them by data-facet-* and a second copy would make
                that ambiguous). The one exception is the server HTML and the
                hydration render, which cannot know the viewport
                (useFacetPlacement): there the sidebar markup is shown from lg
                by a breakpoint, and on a phone the sheet takes over once
                hydrated. The sheet stays open while facets are toggled — they
                are multi-select — and says live how many results the choice
                leaves. */}
            {waiting && <div className="sr-side sr-waiting" aria-hidden="true"><FacetBones /></div>}
            {showFacets && facetPlacement !== "sheet" && (
              <aside className={`${facetPlacement === "css" ? "hidden lg:block " : ""}sr-side`} aria-label={t("filter")}>
                {facets("panel")}
              </aside>
            )}
            {showFacets && facetPlacement === "sheet" && (
              <GlassSheet
                open={mobileFacetsOpen}
                onClose={closeFacets}
                title={t("filter")}
                closeLabel={tNav("close")}
                className={sheetClass}
                footer={
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={clearFilters} disabled={activeFilterCount === 0} className="sr-line flex-1">
                      {t("clearFilters")}
                    </button>
                    <button type="button" onClick={closeFacets} className="sr-solid flex-[1.4]">
                      {t("showResults", { count: total })}
                    </button>
                  </div>
                }
              >
                {facets("sheet")}
              </GlassSheet>
            )}

            <div className="sr-results" aria-busy={waiting || refreshing}>
              {showFacets && (
                <div className="sr-bar under-topbar">
                  <button
                    type="button"
                    onClick={() => setMobileFacetsOpen((v) => !v)}
                    aria-expanded={mobileFacetsOpen}
                    aria-haspopup="dialog"
                    data-testid="facets-toggle"
                    className="sr-line"
                  >
                    <SlidersHorizontal aria-hidden="true" />
                    {t("filter")}
                    {activeFilterCount > 0 && ` (${activeFilterCount})`}
                  </button>
                  {sortSelect}
                </div>
              )}

              {/* ── Partial: a collection that could not be searched is SAID ──── */}
              {partial.length > 0 && !waiting && !error && (
                <p role="status" className="sr-notice sr-notice--warning">
                  {t("partialNotice", { collections: partial.map((leg) => t(PARTIAL_LABEL[leg] ?? "partialPageText")).join(", ") })}
                </p>
              )}

              {error && !loading && <div role="alert" className="sr-notice sr-notice--error">{error}</div>}

              {waiting && (
                <>
                  <div className="sr-waiting" aria-hidden="true"><BarBones /></div>
                  <div className="sr-head"><h2 className="sr-heading font-record">{t("suggestSearching")}</h2></div>
                  <div className="sr-waiting" aria-hidden="true">
                    <RelatedBones />
                    <ListBones />
                  </div>
                </>
              )}

              {listed && (
                <>
                  <div className="sr-head">
                    <h2 className="sr-heading font-record">
                      {t.rich("resultsHeading", {
                        count: total,
                        query: answered,
                        n: () => <RollingCount value={total} locale={locale} />,
                        q: (chunks) => <span lang={langFor(answered, locale) ?? undefined}>{chunks}</span>,
                      })}
                    </h2>
                    <ResultsTools view={view} onView={setView} label={t("viewLabel")} options={[["list", t("viewList"), List], ["covers", t("viewCovers"), LayoutGrid]]}>
                      {sortSelect}
                    </ResultsTools>
                  </div>
                  {/* ── Closest-matches notice (typo-tolerant fallback) ── */}
                  {fuzzy && <p className="sr-notice">{t("fuzzyNotice", { query: answered })}</p>}
                  {related.length > 0 && (
                    <p className="sr-related scroll-row">
                      <span>{t("relatedSearches")}</span>
                      {related.map((term) => (
                        <Link key={term} href={`/search?q=${encodeURIComponent(term)}`} prefetch={false} lang={langFor(term, locale) ?? undefined}>
                          {term}
                        </Link>
                      ))}
                    </p>
                  )}
                </>
              )}

              {chips.length > 0 && !insideOnly && (
                <div className="sr-chips">
                  {chips.map((chip) => (
                    <button key={chip.key} type="button" onClick={chip.remove} aria-label={t("removeFilter", { label: chip.label })}>
                      {chip.label}
                      <X aria-hidden="true" />
                    </button>
                  ))}
                  <button type="button" onClick={clearFilters} className="sr-text">{t("clearAll")}</button>
                </div>
              )}

              {/* What the answer holds: it stays, dimmed, while the next one is fetched. */}
              <div className="sr-answer" data-dim={refreshing || undefined}>
                {onlyInside && <InsideDocuments hits={pageHits} query={answered} lead />}

                {noResults && (activeFilterCount > 0 ? (
                  <NothingWithFilters onClear={clearFilters} />
                ) : (
                  <NothingFound
                    query={answered}
                    terms={(relatedSubjects.length > 0 ? relatedSubjects : popularSearches).slice(0, 6)}
                    popular={popularResources}
                  />
                ))}

                {listed && (
                  <>
                    {/* ONE list, whatever the scope: across collections it is
                        ranked by relevance alone, with a record the reader
                        named first (compareAcrossCollections); each row's
                        first words say what it is. */}
                    <div ref={listRef} className="sr-list" data-view={view}>
                      {results.map((r, i) => (
                        <ResultRow
                          key={resultKey(r)}
                          result={r}
                          query={answered}
                          index={i}
                          selected={resultKey(r) === selectedKey}
                          opensOnClick={hasPreviewColumn}
                          onPick={pick}
                        />
                      ))}
                    </div>

                    <div className="sr-more">
                      {total > 0 && <p>{t("shownOf", { shown: Math.min(results.length, Math.max(total, results.length)), total: Math.max(total, results.length) })}</p>}
                      {/* A link to the next page, so a reader without JavaScript can
                          follow it (9.3); with JavaScript the click is taken over and
                          the page APPENDS in place, without a navigation. */}
                      {hasMore && (
                        <Link
                          href={nextPageHref()}
                          prefetch={false}
                          onClick={(e) => {
                            e.preventDefault();
                            if (!loadingMore) setPage((p) => p + 1);
                          }}
                          aria-disabled={loadingMore || undefined}
                          aria-busy={loadingMore}
                          className="sr-line"
                        >
                          {t("loadMore")}
                        </Link>
                      )}
                    </div>
                  </>
                )}

                {/* Some titles already matched, so these are supplementary —
                    unless their own tab is open. */}
                {pageHits.length > 0 && !onlyInside && (insideOnly || (hasResults && showsPageHits)) && (
                  <InsideDocuments hits={pageHits} query={answered} lead={false} />
                )}
              </div>
            </div>

            {/* The preview has a column from 1240px and is a sheet below it;
                the assistant's card stands under the preview, or under the
                results where there is no such column. */}
            <aside ref={previewRef} className="sr-rail" aria-label={t("previewLabel")}>
              {waiting && <div className="sr-waiting" aria-hidden="true"><PreviewBones /></div>}
              {selected && (
                <div className="sr-pv" key={selectedKey}>
                  <ResultPreview result={selected} query={answered} citing={citing} onCite={toggleCite} />
                  <p className="sr-keys">
                    {t.rich("previewKeys", { k: (chunks) => <kbd>{chunks}</kbd> })}
                  </p>
                </div>
              )}
              {!waiting && !error && <AskLibraryCard query={answered} />}
            </aside>
            {selected && (
              <GlassSheet open={previewOpen} onClose={closePreview} title={badgeOf(selected, t)} closeLabel={tNav("close")} className={sheetClass}>
                <div className="sr-pv sr-pv--sheet">
                  <ResultPreview result={selected} query={answered} citing={citing} onCite={toggleCite} />
                </div>
              </GlassSheet>
            )}
          </div>
        )}
      </div>
    </SavedBooksProvider>
  );
}
