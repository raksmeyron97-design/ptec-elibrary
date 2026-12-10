"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useCallback, useSyncExternalStore } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import Icon from "@/components/ui/core/Icon";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import GlassSheet from "@/components/ui/glass/GlassSheet";
import { openLibraryAssistant } from "@/lib/ask/open";
import type { NativeSearchResponse, SearchResult, SearchCounts, SearchResultType, PageHit } from "@/app/api/search/native/route";
import type { Suggestion } from "@/app/api/books/suggestions/route";
import { useBookSuggestions } from "@/components/ui/search/useBookSuggestions";
import SearchAdvancedModal from "@/components/ui/search/SearchAdvancedModal";
import SearchFacets from "./SearchFacets";
import { isAvailability } from "@/lib/search/availability";
import {
  FACET_DIMENSIONS,
  FACET_PARAM_KEYS,
  parseFacetSelections,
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
import "@/app/gcse.css";

const SUGGESTION_TYPE_ICON: Record<Suggestion["type"], "library" | "account" | "bookmark" | "school" | "file-check" | "map-pin"> = {
  book: "library",
  author: "account",
  category: "bookmark",
  research: "school",
  publication: "file-check",
  catalog: "library",
  learning_path: "map-pin",
  post: "bookmark",
};

const SUGGESTION_TYPE_LABEL_KEY: Record<Suggestion["type"], "suggestBooks" | "suggestAuthors" | "suggestCategories" | "suggestTheses" | "suggestPublications" | "suggestCatalog" | "suggestLearningPaths" | "suggestNews"> = {
  book: "suggestBooks",
  author: "suggestAuthors",
  category: "suggestCategories",
  research: "suggestTheses",
  publication: "suggestPublications",
  catalog: "suggestCatalog",
  learning_path: "suggestLearningPaths",
  post: "suggestNews",
};

function highlightMatch(text: string, query: string) {
  if (!query) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark
        className="rounded-sm not-italic"
        style={{ background: "color-mix(in srgb, var(--ptec-brand) 24%, transparent)", color: "var(--ptec-text-heading)" }}
      >
        {text.slice(idx, idx + query.length)}
      </mark>
      {text.slice(idx + query.length)}
    </>
  );
}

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
const TAB_LABEL_KEY: Record<ActiveType, "tabAll" | "tabBooks" | "tabTheses" | "tabPublications" | "tabCatalog" | "tabLearningPaths" | "tabPosts"> = {
  all:      "tabAll",
  book:     "tabBooks",
  research: "tabTheses",
  publication: "tabPublications",
  catalog:  "tabCatalog",
  learning_path: "tabLearningPaths",
  post:     "tabPosts",
};

/**
 * Which library a search covers (Phase 9.2, docs/UNIFIED-DISCOVERY.md). The
 * Physical library IS the catalogue tab (`type=catalog`), so an old link to it
 * lands in the right place; the type chips narrow the Digital library.
 */
type Scope = "all" | "digital" | "physical";
const SCOPE_IDS: Scope[] = ["all", "digital", "physical"];
const SCOPE_LABEL_KEY: Record<Scope, "tabAll" | "scopeDigital" | "scopePhysical"> = {
  all: "tabAll",
  digital: "scopeDigital",
  physical: "scopePhysical",
};
const DIGITAL_TYPE_IDS: SearchResultType[] = ["book", "research", "publication", "learning_path", "post"];

const TYPE_BADGE: Record<SearchResultType, { labelKey: "badgeBook" | "badgeThesis" | "badgePublication" | "badgeCatalog" | "badgeLearningPath" | "badgePost"; className: string }> = {
  book:     { labelKey: "badgeBook",   className: "bg-blue-500/15 text-blue-700 border-blue-500/25 dark:bg-blue-400/10 dark:text-blue-300 dark:border-blue-400/25" },
  research: { labelKey: "badgeThesis", className: "bg-green-600/15 text-green-800 border-green-600/25 dark:bg-green-400/10 dark:text-green-300 dark:border-green-400/25" },
  publication: { labelKey: "badgePublication", className: "bg-cyan-600/15 text-cyan-800 border-cyan-500/25 dark:bg-cyan-400/10 dark:text-cyan-300 dark:border-cyan-400/25" },
  catalog:  { labelKey: "badgeCatalog", className: "bg-amber-500/15 text-amber-800 border-amber-500/25 dark:bg-amber-400/10 dark:text-amber-300 dark:border-amber-400/25" },
  learning_path: { labelKey: "badgeLearningPath", className: "bg-rose-500/15 text-rose-700 border-rose-500/25 dark:bg-rose-400/10 dark:text-rose-300 dark:border-rose-400/25" },
  post:     { labelKey: "badgePost",   className: "bg-purple-500/15 text-purple-800 border-purple-500/25 dark:bg-purple-400/10 dark:text-purple-300 dark:border-purple-400/25" },
};

const COVER_PLACEHOLDER_COLORS: Record<SearchResultType, string> = {
  book: "bg-blue-600",
  research: "bg-green-700",
  publication: "bg-cyan-700",
  // amber-600 is the odd one out: white on it is 3.19:1, below AA. The
  // other five -600 ramps clear 4.8-5.2:1 against white, so only this one
  // steps down a shade.
  catalog: "bg-amber-700",
  learning_path: "bg-rose-600",
  post: "bg-purple-600",
};

// ── Cover placeholder ──────────────────────────────────────────────────────────
function CoverPlaceholder({ title, type }: { title: string; type: SearchResultType }) {
  const initials = title
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <div className={`flex h-full w-full items-center justify-center rounded-lg ${COVER_PLACEHOLDER_COLORS[type]} text-white text-[13px] font-bold`}>
      {initials || "—"}
    </div>
  );
}

function trackSearchClick(result: SearchResult, query: string, action: string) {
  if (!query.trim()) return;
  fetch("/api/search/click", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      q: query,
      resultType: result.type,
      resultId: result.id,
      resultUrl: result.url,
      resultTitle: result.title,
      action,
    }),
    keepalive: true,
  }).catch(() => {});
}

// ── Single result card ─────────────────────────────────────────────────────────
// One grid, two arrangements, and never two copies of a link:
//   phones  [cover | text]      actions on their own full-width line, one row
//           [ actions ────── ]  that scrolls rather than wrapping to two
//   sm+     [cover | text   ]   actions back under the text, wrapping, exactly
//           [      | actions]   as before
// Measured on production at 390px, five 32px buttons wrapping to two rows plus
// up to five match chips made each result ~270px — two and a half per screen.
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

function ResultCard({ result, query }: { result: SearchResult; query: string }) {
  const t = useTranslations("search");
  const badge = TYPE_BADGE[result.type];
  // Phones get 40px targets and the first action (Read, when there is one)
  // filled, so the most useful tap is the obvious one; from sm the original
  // compact outline buttons are unchanged.
  const actionClass =
    "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-divider bg-bg-surface px-3 text-[12.5px] font-semibold text-text-muted transition-colors hover:border-brand/40 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/40 sm:h-8 sm:rounded-lg sm:px-2.5 sm:text-[11.5px]";
  const primaryActionClass =
    "max-sm:border-brand max-sm:bg-brand max-sm:text-brand-contrast max-sm:hover:text-brand-contrast";

  // A print book's first action is where it stands (Phase 9.2): the detail
  // page's `#where` card holds the call number and what can be said about
  // availability. A digital record's is Read.
  const printBook = result.type === "catalog";
  const viewHref = result.actions?.view ?? result.url;
  const actions = [
    result.actions?.read ? { key: "read", href: result.actions.read, label: t("actionRead"), icon: "pdf" as const } : null,
    viewHref
      ? printBook
        ? { key: "where", href: `${viewHref}#where`, label: t("actionWhere"), icon: "map-pin" as const }
        : { key: "view", href: viewHref, label: t("actionView"), icon: "eye" as const }
      : null,
    result.actions?.download ? { key: "download", href: result.actions.download, label: t("actionDownload"), icon: "download" as const } : null,
    result.actions?.cite ? { key: "cite", href: result.actions.cite, label: t("actionCite"), icon: "bookmark" as const } : null,
    result.actions?.save ? { key: "save", href: result.actions.save, label: t("actionSave"), icon: "bookmark-plus" as const } : null,
  ].filter(Boolean) as { key: string; href: string; label: string; icon: Parameters<typeof Icon>[0]["name"] }[];

  return (
    <article
      className="group grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-3 rounded-[14px] border border-divider bg-bg-surface p-3.5 transition-all duration-150 hover:border-brand/30 hover:shadow-sm sm:gap-x-3.5 sm:p-4"
    >
      {/* Cover */}
      <Link
        href={result.url}
        onClick={() => trackSearchClick(result, query, "cover")}
        className="h-[76px] w-14 shrink-0 overflow-hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/50 sm:row-span-2 sm:h-16 sm:w-12"
        aria-label={result.title}
      >
        {result.coverUrl ? (
          <Image
            src={result.coverUrl}
            alt=""
            width={56}
            height={76}
            className="h-full w-full object-cover"
            unoptimized
          />
        ) : (
          <CoverPlaceholder title={result.title} type={result.type} />
        )}
      </Link>

      {/* Body */}
      <div className="min-w-0">
        <div className="mb-1 flex flex-wrap items-center gap-1.5">
          {/* The format badge: what this record IS, in the reader's language —
              "E-book · PDF" only when a file is actually there. */}
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
          >
            {result.type === "book" && result.format === "PDF" && result.availability !== "metadata_only"
              ? t("badgeBookPdf")
              : t(badge.labelKey)}
          </span>
          {result.department && (
            <span className="text-[10px] font-medium" style={{ color: "var(--ptec-text-muted)" }}>
              {result.department}
            </span>
          )}
          {result.language && (
            <span
              className="rounded-full border px-1.5 py-0.5 text-[10px] font-semibold"
              style={{ borderColor: "var(--ptec-border)", color: "var(--ptec-text-muted)" }}
            >
              {result.language}
            </span>
          )}
          {result.year && (
            <span className="text-[10px] font-medium" style={{ color: "var(--ptec-text-muted)" }}>
              · {result.year}
            </span>
          )}
        </div>

        {/* Three lines on phones: a Khmer title needs them at this width, and
            1.5 leading keeps the clamp from shaving the subscripts off the
            last visible line. */}
        <Link
          href={result.url}
          onClick={() => trackSearchClick(result, query, "title")}
          className="line-clamp-3 rounded-sm text-[15px] font-semibold leading-[1.5] transition-colors group-hover:text-[color:var(--ptec-brand)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/50 sm:line-clamp-2 sm:text-[14px] sm:leading-snug"
          style={{ color: "var(--ptec-text-heading)" }}
        >
          {highlightMatch(result.title, query)}
        </Link>

        {result.author && (
          <p className="mt-0.5 line-clamp-1 text-[12.5px] sm:line-clamp-none sm:text-[12px]" style={{ color: "var(--ptec-text-muted)" }}>
            {highlightMatch(result.author, query)}
          </p>
        )}

        {result.excerpt && (
          <p
            className="mt-1 line-clamp-2 max-w-[86ch] text-[12.5px] leading-[1.6] sm:text-[12px] sm:leading-relaxed"
            style={{ color: "var(--ptec-text-body)" }}
          >
            {highlightMatch(result.excerpt, query)}
          </p>
        )}

        {/* Match evidence: one line on phones (the tail fades rather than
            wrapping to a second row of chips), wrapping from sm as before. */}
        {(result.matchedFields?.length || result.availability) && (
          <div className="mt-2 flex gap-1.5 max-sm:flex-nowrap max-sm:overflow-hidden max-sm:[mask-image:linear-gradient(to_right,#000_82%,transparent)] sm:flex-wrap">
            {result.matchedFields?.slice(0, 4).map((field) => (
              <span
                key={field}
                className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                style={{ background: "var(--ptec-bg-body)", color: "var(--ptec-text-muted)" }}
              >
                {t("matchedField", { field: t.has(`matchedFieldName.${field}`) ? t(`matchedFieldName.${field}`) : field })}
              </span>
            ))}
            {result.availability && (
              <span className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium" style={{ background: "var(--ptec-bg-body)", color: "var(--ptec-text-muted)" }}>
                {isAvailability(result.availability) ? t(`availabilityValue.${result.availability}`) : result.availability}
              </span>
            )}
          </div>
        )}

        {/* Physical copies: only what the catalog record itself states, call
            number first — it is how a reader finds the book. One line of text
            joined here, so a wrap never starts with a stray "·". */}
        {printBook && (result.copiesTotal != null || result.shelfLocation || result.ddc) && (
          <p className="mt-1.5 text-[11.5px] font-medium leading-[1.6]" style={{ color: "var(--ptec-text-muted)" }}>
            {[
              result.ddc ? t("callNumber", { code: result.ddc }) : null,
              result.shelfLocation ? t("shelf", { location: result.shelfLocation }) : null,
              result.copiesTotal == null
                ? null
                : // The route sends a shelf count only once availability is live
                  // (CATALOG_AVAILABILITY_LIVE); until then every copy reads
                  // "available" and the honest answer is the desk.
                  result.copiesAvailable != null
                  ? t("copiesAvailable", { available: result.copiesAvailable, total: result.copiesTotal })
                  : `${t("copiesHeld", { total: result.copiesTotal })} · ${t("askAtDesk")}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}

        {/* Rating for books */}
        {result.type === "book" && result.rating != null && result.rating > 0 && (
          <div className="mt-1.5 flex items-center gap-1">
            <svg className="h-3 w-3 fill-amber-400 stroke-amber-400" viewBox="0 0 24 24" strokeWidth={1}>
              <path d="m12 2 3 6.4 7 .8-5.2 4.8 1.4 6.9L12 17.4 5.8 21l1.4-6.9L2 9.2l7-.8L12 2Z" />
            </svg>
            <span className="text-[11px] font-semibold" style={{ color: "var(--ptec-text-muted)" }}>
              {Number(result.rating).toFixed(1)}
            </span>
            {result.downloadCount != null && result.downloadCount > 0 && (
              <span className="text-[11px]" style={{ color: "var(--ptec-text-muted)" }}>
                · {t("downloadsCount", { count: result.downloadCount })}
              </span>
            )}
          </div>
        )}

        {/* Learning-path metadata: modules · steps · estimated duration */}
        {result.type === "learning_path" && (result.pathSteps || result.pathModules || result.pathDurationMin) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-medium" style={{ color: "var(--ptec-text-muted)" }}>
            {result.pathModules ? <span>{t("pathModules", { count: result.pathModules })}</span> : null}
            {result.pathSteps ? <span>· {t("pathSteps", { count: result.pathSteps })}</span> : null}
            {result.pathDurationMin ? <span>· {t("pathDuration", { minutes: result.pathDurationMin })}</span> : null}
          </div>
        )}

      </div>

      {actions.length > 0 && (
        <div className="scroll-row col-span-2 flex gap-2 overflow-x-auto sm:col-span-1 sm:col-start-2 sm:flex-wrap sm:overflow-visible">
          {actions.slice(0, 5).map((action, index) => (
            <Link
              key={action.key}
              href={action.href}
              onClick={() => trackSearchClick(result, query, action.key)}
              className={`${actionClass} ${index === 0 ? primaryActionClass : ""}`}
            >
              <Icon name={action.icon} className="text-[12px]" />
              {action.label}
            </Link>
          ))}
        </div>
      )}
    </article>
  );
}

// ── "Ask the library" ─────────────────────────────────────────────────────────
// The search results' door to the assistant. Not an <article> — the result
// count on this page is `article` elements (e2e/search-facets.spec.ts) — and
// the query only PRE-FILLS the assistant: sending spends the reader's quota.
function AskLibraryCard({ query }: { query: string }) {
  const t = useTranslations("search");
  const tAsk = useTranslations("ask");
  return (
    <div
      data-testid="search-ask-library"
      className="flex items-start gap-3 rounded-[14px] border border-surface-brand-line bg-surface-brand-soft p-4"
    >
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-contrast"
      >
        <Sparkles className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-semibold leading-snug text-text-heading">{t("askTitle", { query })}</p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-text-body">{t("askBody")}</p>
        <button
          type="button"
          onClick={() => openLibraryAssistant({ prompt: query })}
          className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-[13px] font-semibold text-brand-contrast transition-colors hover:bg-brand-hover"
        >
          {tAsk("open")}
        </button>
      </div>
    </div>
  );
}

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

  const {
    query: input,
    setQuery: setInput,
    suggestions,
    loading: suggestLoading,
    open: suggestOpen,
    setOpen: setSuggestOpen,
    activeIdx,
    setActiveIdx,
    grouped,
    groupOrder,
    navigate: navigateToQuery,
    pickSuggestion,
  } = useBookSuggestions({ initialQuery: q, basePath: "/search" });

  const [focused, setFocused] = useState(false);
  const [loading, setLoading] = useState(pendingOnServer && q.trim() !== "");
  const [loadingMore, setLoadingMore] = useState(false);
  const [results, setResults] = useState<SearchResult[] | null>(served?.results ?? null);
  const [counts, setCounts] = useState<SearchCounts | null>(served?.counts ?? null);
  const [facetCounts, setFacetCounts] = useState<SearchFacetCounts | null>(served?.facetCounts ?? null);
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

  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fetchedTrending = useRef(false);

  // The type tab lives in the URL (shareable, back-button safe), like q and the facets.
  const typeParam = params.get("type") ?? "all";
  const activeType: ActiveType = (TAB_IDS as string[]).includes(typeParam) ? (typeParam as ActiveType) : "all";
  const scopeParam = params.get("scope");
  const activeScope: Scope =
    activeType === "catalog" || scopeParam === "physical"
      ? "physical"
      : activeType !== "all" || scopeParam === "digital"
        ? "digital"
        : "all";
  // What the API is asked for: the Physical library is the catalogue tab.
  const effectiveType: ActiveType = activeScope === "physical" ? "catalog" : activeType;
  // "Load more" APPENDS the next page — it used to replace the list with it.
  // A deeper page is only ever appended to the list it continues: if anything
  // else changed (query, filters, back/forward) the search starts over at 1.
  const paramsKey = params.toString();
  const listKeyRef = useRef<string | null>(served ? `${q}|${effectiveType}|${paramsKey}` : null);
  // The one search the server already answered (served or failed), keyed like
  // the effect below. It stands until the search changes, and not a render
  // longer: Back to this URL later must fetch, because by then the list on
  // screen belongs to whatever came in between.
  const servedKeyRef = useRef<string | null>(
    initial && !pendingOnServer ? `${q}|${effectiveType}|${paramsKey}#${served?.page ?? 1}` : null,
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

  // Close suggestions dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (
        !inputRef.current?.contains(e.target as Node) &&
        !dropdownRef.current?.contains(e.target as Node)
      ) {
        setSuggestOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [setSuggestOpen]);

  // Keyboard "/" shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Advanced-search filters — derived straight from the URL, same as `q`.
  // Facet dimensions (types/subject/lang/year/availability) are multi-select
  // and parsed separately below.
  const filterDept = params.get("dept") ?? "";
  const filterAuthor = params.get("author") ?? "";
  const filterAdvisor = params.get("advisor") ?? "";
  const filterProgram = params.get("program") ?? "";
  const filterCohort = params.get("cohort") ?? "";
  const filterFormat = params.get("format") ?? "";
  const filterViews = params.get("views") ?? "";
  const filterDownloads = params.get("downloads") ?? "";
  const filterRating = params.get("rating") ?? "";
  const filterIsbn = params.get("isbn") ?? "";
  const filterPublisher = params.get("publisher") ?? "";
  const sort = params.get("sort") ?? "relevance";

  const selections = parseFacetSelections((key) => params.get(key));
  const selectedFacetCount = FACET_DIMENSIONS.reduce((sum, dim) => sum + selections[dim].length, 0);
  const activeFilterCount =
    [
      filterDept, filterAuthor, filterAdvisor, filterProgram, filterCohort,
      filterFormat, filterViews, filterDownloads, filterRating, filterIsbn, filterPublisher,
    ].filter(Boolean).length + selectedFacetCount;

  // Run search whenever q, activeType, page, or the URL filter state changes
  const runSearch = useCallback(
    async (query: string, type: ActiveType, pg: number) => {
      const listKey = `${query}|${type}|${paramsKey}`;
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
        for (const [key, value] of params.entries()) url.searchParams.set(key, value);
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
        setCounts(data.counts ?? null);
        setFacetCounts(data.facetCounts ?? null);
        setHasMore(data.hasMore ?? false);
        setFuzzy(data.fuzzy ?? false);
        setPageHits(data.pageHits ?? []);
        setRelatedSubjects(data.relatedSubjects ?? []);
        setPopularResources(data.popularResources ?? []);
        setPartial(Array.isArray(data.partial) ? data.partial : []);
        setPhysicalLive(data.physical?.availabilityLive === true);
        setLoading(false);
        setLoadingMore(false);
      } catch (err: unknown) {
        if ((err as Error)?.name === "AbortError") return;
        setError(t("errorGeneric"));
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [t, params, paramsKey],
  );

  useEffect(() => {
    // The fallback shown while the server searches never fetches: the real
    // page replaces it with the answer.
    if (pendingOnServer) return;
    const key = `${q}|${effectiveType}|${paramsKey}#${page}`;
    if (servedKeyRef.current === key) return;
    servedKeyRef.current = null;
    runSearch(q, effectiveType, page);
  }, [q, effectiveType, page, paramsKey, pendingOnServer, runSearch]);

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
  const toggleFacet = (dim: FacetDimension, value: string) => {
    const key = FACET_PARAM_KEYS[dim];
    const next = nextParams();
    const current = dim === "subjects" ? (next.get("subject") ?? next.get("category")) : next.get(key);
    const merged = toggleListParam(current, value);
    if (merged) next.set(key, merged);
    else next.delete(key);
    if (dim === "subjects") next.delete("category");
    setPage(1);
    router.push(searchHref(next));
  };

  const removeFilter = (key: string) => {
    const next = nextParams();
    next.delete(key);
    setPage(1);
    router.push(searchHref(next));
  };

  const clearFilters = () => {
    const next = nextParams();
    for (const key of [
      "types", "lang", "subject", "category", "dept", "author", "advisor", "program",
      "cohort", "year", "format", "availability", "views", "downloads", "rating",
      "isbn", "publisher",
    ]) {
      next.delete(key);
    }
    setPage(1);
    router.push(searchHref(next));
  };

  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const t = input.trim();
    if (!t) return;
    if (t !== q) {
      navigateToQuery(t);
    } else {
      setSuggestOpen(false);
      runSearch(t, activeType, 1);
    }
  };

  /**
   * Whether the suggestions dropdown is actually ON THE PAGE. `suggestOpen`
   * alone is not that question — the dropdown also needs something to show —
   * so `aria-expanded` claimed an open popup that was not rendered and
   * `aria-controls` pointed at an id nothing had created. One derived value
   * for all three ARIA attributes and the render, so they cannot disagree.
   */
  const suggestVisible =
    suggestOpen && (input.length >= 2 || recentSearches.length > 0 || trending.length > 0);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!suggestOpen) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, -1));
    } else if (e.key === "Enter" && activeIdx >= 0) {
      e.preventDefault();
      pickSuggestion(suggestions[activeIdx]);
    } else if (e.key === "Escape") {
      setSuggestOpen(false);
      setActiveIdx(-1);
    }
  };

  /** A type chip narrows the Digital library; the active chip widens it again. */
  const typeHref = (type: ActiveType) => {
    const next = nextParams();
    if (type === "all" || type === activeType) next.delete("type");
    else {
      next.set("type", type);
      next.set("scope", "digital");
    }
    return searchHref(next);
  };

  const scopeHref = (scope: Scope) => {
    const next = nextParams();
    next.delete("type");
    if (scope === "all") next.delete("scope");
    else next.set("scope", scope);
    return searchHref(next);
  };

  /** Load more's address: what a reader without JavaScript follows. */
  const nextPageHref = () => {
    const next = nextParams();
    next.set("page", String(page + 1));
    return searchHref(next);
  };

  const handleSortChange = (value: string) => {
    const next = nextParams();
    if (value === "relevance") next.delete("sort");
    else next.set("sort", value);
    setPage(1);
    router.push(searchHref(next));
  };

  const clearInput = () => { setInput(""); setSuggestOpen(true); inputRef.current?.focus(); };

  // Chip count badge
  const countFor = (type: ActiveType): number => {
    if (!counts) return 0;
    if (type === "all") return counts.total;
    return counts[type] ?? 0;
  };

  /** A scope's count — known only from a blended answer, which runs every leg. */
  const scopeCount = (scope: Scope): number | null => {
    if (!counts || effectiveType !== "all") return null;
    const digital = DIGITAL_TYPE_IDS.reduce((sum, type) => sum + (counts[type] ?? 0), 0);
    return scope === "physical" ? counts.catalog ?? 0 : scope === "digital" ? digital : digital + (counts.catalog ?? 0);
  };

  const hasResults = results !== null && results.length > 0;
  // Page hits count as results too — a term found only inside PDF body text
  // must not render the "no results" dead-end.
  const noResults = results !== null && results.length === 0 && pageHits.length === 0 && !loading;

  // The case full-text search exists for: the catalogue record matched nothing,
  // but the words are inside the documents. Without this the page rendered an
  // empty results area with the page hits stranded underneath it, which reads
  // as "nothing found" — the opposite of what happened.
  // Which tabs render "found inside". This must agree with the tabs the API
  // returns page hits FOR (`isPageBearing` in app/api/search/native/route.ts,
  // page 1 only) — a tab missing here drops hits the server already paid to
  // fetch, and a tab added here without the server change renders nothing.
  // Theses and publications are supported server-side and can join by being
  // listed here.
  const showsPageHits = effectiveType === "all" || effectiveType === "book";

  const onlyInside =
    results !== null && results.length === 0 && pageHits.length > 0 && !loading && showsPageHits;

  /** The "found inside" cards. Shared by the two placements below: leading the
   *  results when full-text is the only thing that matched, trailing them
   *  otherwise. Extracted so the two can never drift apart. */
  function pageHitCards() {
    return (
      <div className="flex flex-col gap-2.5">
        {pageHits.map((hit) => (
        <Link
          key={`${hit.recordType}-${hit.recordId}`}
          href={hit.url}
          className="group relative overflow-hidden rounded-[14px] border p-4 pl-5 transition-all hover:shadow-md"
          style={{ background: "var(--ptec-bg-surface)", borderColor: "var(--ptec-border)" }}
        >
          {/* Bookmark spine — marks the card as a passage pulled from a page */}
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 w-[3px] transition-opacity opacity-60 group-hover:opacity-100"
            style={{ background: "var(--ptec-brand)" }}
          />
          <blockquote
            className="text-[14.5px] leading-relaxed"
            style={{
              color: "var(--ptec-text-body)",
              fontFamily: "var(--font-var-serif), var(--font-var-hanuman), Georgia, serif",
            }}
          >
            {hit.snippet}
          </blockquote>
          <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
            <span className="font-bold group-hover:underline underline-offset-2" style={{ color: "var(--ptec-text-heading)" }}>
              {hit.title}
            </span>
            <span className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold" style={{ background: "var(--ptec-bg-body)", color: "var(--ptec-text-muted)" }}>
              {t("onPage", { page: hit.pageNo })}
            </span>
            {hit.matchType === "semantic" && (
              <span
                className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                style={{
                  background: "color-mix(in srgb, var(--ptec-brand) 9%, transparent)",
                  color: "var(--ptec-brand)",
                }}
              >
                {t("relatedPassage")}
              </span>
            )}
          </p>
        </Link>
        ))}
      </div>
    );
  }


  const hasFacetValues =
    // `?.`: an answer from before a dimension existed (a cached one, a test
    // fixture) does not carry it, and must not take the page down.
    facetCounts !== null && FACET_DIMENSIONS.some((dim) => (facetCounts[dim]?.length ?? 0) > 0);

  return (
    <>
      <div className="mx-auto max-w-3xl">
      {/* ── Search bar ────────────────────────────────────────────────────── */}
      {/* A real GET form (9.3): without JavaScript it submits itself, taking
          the rest of the search (scope, filters, sort) with it but never the
          page number; with it, onSubmit takes over as before. */}
      <form action={locale === "km" ? "/km/search" : "/search"} method="get" onSubmit={handleSearch} className="mb-8">
        {[...params.entries()]
          .filter(([key]) => key !== "q" && key !== "page")
          .map(([key, value]) => (
            <input key={`${key}=${value}`} type="hidden" name={key} value={value} />
          ))}
        <div
          className="relative flex items-center h-[52px] rounded-2xl overflow-hidden transition-all duration-200"
          style={{
            background: "var(--ptec-bg-surface)",
            border: `1.5px solid ${focused ? "var(--ptec-brand)" : "var(--ptec-border)"}`,
            boxShadow: focused
              ? "0 0 0 3px color-mix(in srgb, var(--ptec-brand) 12%, transparent), 0 2px 8px rgba(30,58,138,0.06)"
              : "0 1px 4px rgba(11,21,48,0.04)",
          }}
        >
          <span className="flex-shrink-0 pl-4 pr-2.5 pointer-events-none">
            <Icon
              name="search"
              className="text-[17px]"
              style={{ color: focused ? "var(--ptec-brand)" : "var(--ptec-text-muted)", transition: "color 0.15s" } as React.CSSProperties}
            />
          </span>

          <input
            ref={inputRef}
            type="text"
            name="q"
            value={input}
            onChange={(e) => { setInput(e.target.value); setSuggestOpen(true); }}
            onFocus={() => { setFocused(true); setSuggestOpen(true); }}
            onBlur={() => setFocused(false)}
            onKeyDown={handleInputKeyDown}
            placeholder={t("placeholder")}
            aria-label={t("ariaLabel")}
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={suggestVisible}
            aria-haspopup="listbox"
            aria-controls={suggestVisible ? "search-page-listbox" : undefined}
            aria-activedescendant={
              suggestVisible && activeIdx >= 0 ? `search-suggestion-${activeIdx}` : undefined
            }
            // 16px on phones: iOS Safari zooms the whole page into any field
            // under 16px on focus, and the reader then has to pinch back out.
            className="flex-1 min-w-0 h-full bg-transparent text-base font-medium outline-none placeholder:font-normal sm:text-[15px]"
            style={{ color: "var(--ptec-text-heading)" }}
          />

          {!focused && !input && (
            <kbd
              aria-hidden="true"
              className="hidden sm:inline-flex flex-shrink-0 items-center justify-center h-5 min-w-[20px] px-1.5 mr-1 rounded-md text-[11px] font-semibold"
              style={{ color: "var(--ptec-text-muted)", border: "1px solid var(--ptec-border)", background: "var(--ptec-bg-body)" }}
            >
              /
            </kbd>
          )}

          {input && (
            <button
              type="button"
              onClick={clearInput}
              aria-label={t("clearInput")}
              className="flex-shrink-0 flex items-center justify-center w-7 h-7 rounded-full mx-1 cursor-pointer transition-colors duration-150 hover:bg-[color-mix(in_srgb,var(--ptec-border)_80%,transparent)]"
              style={{ color: "var(--ptec-text-muted)" }}
            >
              <Icon name="x" className="text-[12px]" />
            </button>
          )}

          <button
            type="submit"
            // Not disabled until hydrated: without JavaScript nothing would
            // ever enable it, and a disabled default button also blocks
            // submitting with Enter.
            disabled={hydrated && !input.trim()}
            aria-label={t("searchButton")}
            className="flex-shrink-0 flex items-center gap-1.5 h-[40px] px-3.5 sm:px-4 mx-1.5 rounded-xl text-[13px] font-semibold transition-all duration-150 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed hover:opacity-90 active:scale-[0.97] focus:outline-none focus:ring-2 focus:ring-focus-ring focus:ring-offset-1"
            style={{ background: "var(--ptec-brand)", color: "var(--ptec-brand-contrast)" }}
          >
            <Icon name="search" className="text-[12px]" />
            <span className="hidden sm:inline">{t("searchButton")}</span>
          </button>
        </div>

        {/* ── Instant suggestions dropdown ──────────────────────────────── */}
        {suggestVisible && (
          <div
            ref={dropdownRef}
            id="search-page-listbox"
            // Only a real option list may carry role="listbox" — the recents/
            // trending chips and loading states are not option children.
            role={input.length >= 2 && suggestions.length > 0 ? "listbox" : undefined}
            aria-label={t("ariaLabel")}
            className="relative z-40 mt-2 overflow-hidden rounded-2xl"
            style={{
              background: "var(--ptec-bg-surface)",
              border: "1px solid var(--ptec-border)",
              boxShadow: "0 12px 32px rgba(11,21,48,0.12)",
            }}
          >
            {input.length < 2 ? (
              <div className="space-y-4 p-4">
                {recentSearches.length > 0 && (
                  <div>
                    <h4 className="mb-2.5 text-[10px] font-bold uppercase tracking-widest" style={{ color: "var(--ptec-text-muted)" }}>
                      {t("suggestRecent")}
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {recentSearches.map((term) => (
                        <button
                          key={term}
                          type="button"
                          onMouseDown={(e) => { e.preventDefault(); navigateToQuery(term); }}
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm cursor-pointer transition-colors"
                          style={{ border: "1px solid var(--ptec-border)", color: "var(--ptec-text-body)" }}
                        >
                          <Icon name="clock" className="text-[12px] opacity-60" />
                          {term}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {trending.length > 0 && (
                  <div>
                    <h4 className="mb-2.5 text-[10px] font-bold uppercase tracking-widest" style={{ color: "var(--ptec-text-muted)" }}>
                      {t("suggestTrending")}
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {trending.map((term) => (
                        <button
                          key={term}
                          type="button"
                          onMouseDown={(e) => { e.preventDefault(); navigateToQuery(term); }}
                          className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium cursor-pointer transition-colors"
                          style={{
                            border: "1px solid color-mix(in srgb, var(--ptec-brand) 25%, transparent)",
                            background: "color-mix(in srgb, var(--ptec-brand) 8%, transparent)",
                            color: "var(--ptec-brand)",
                          }}
                        >
                          <Icon name="star" className="text-[11px] opacity-80" />
                          {term}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : suggestLoading && suggestions.length === 0 ? (
              <div className="flex items-center justify-center gap-2 px-4 py-8 text-sm" style={{ color: "var(--ptec-text-muted)" }}>
                <Icon name="spinner" className="h-4 w-4 animate-spin" />
                {t("suggestSearching")}
              </div>
            ) : suggestions.length === 0 ? (
              <button
                type="button"
                onMouseDown={(e) => { e.preventDefault(); navigateToQuery(input); }}
                className="flex w-full items-center gap-2 px-4 py-4 text-left text-sm cursor-pointer"
                style={{ color: "var(--ptec-text-body)" }}
              >
                <Icon name="search" className="text-[14px] opacity-60" />
                {t("suggestSearchAllFor", { query: input })}
              </button>
            ) : (
              groupOrder.map((type) => {
                const items = grouped[type];
                if (!items?.length) return null;
                return (
                  <div key={type} role="group" aria-labelledby={`search-suggest-group-${type}`}>
                    <div
                      className="flex items-center gap-2 px-4 py-2"
                      style={{ borderBottom: "1px solid var(--ptec-border)", background: "var(--ptec-bg-body)" }}
                      role="presentation"
                    >
                      <Icon name={SUGGESTION_TYPE_ICON[type]} className="text-[12px]" style={{ color: "var(--ptec-brand)" } as React.CSSProperties} aria-hidden />
                      <span id={`search-suggest-group-${type}`} className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "var(--ptec-text-muted)" }}>
                        {t(SUGGESTION_TYPE_LABEL_KEY[type])}
                      </span>
                    </div>
                    {items.map((s, localIdx) => {
                      const globalIdx = suggestions.indexOf(s);
                      const isActive = globalIdx === activeIdx;
                      return (
                        <button
                          key={`${type}-${localIdx}`}
                          id={`search-suggestion-${globalIdx}`}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIdx(globalIdx)}
                          onMouseDown={(e) => { e.preventDefault(); pickSuggestion(s); }}
                          className="flex w-full min-h-[48px] items-center gap-3 px-4 py-2.5 text-left cursor-pointer transition-colors"
                          style={{
                            borderLeft: isActive ? "2px solid var(--ptec-brand)" : "2px solid transparent",
                            background: isActive ? "color-mix(in srgb, var(--ptec-brand) 6%, transparent)" : "transparent",
                          }}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium" style={{ color: "var(--ptec-text-heading)" }}>
                              {highlightMatch(s.label, input)}
                            </span>
                            {(s.type === "book" || s.type === "research" || s.type === "publication" || s.type === "catalog" || s.type === "learning_path" || s.type === "post") && s.sub && (
                              <span className="mt-0.5 block truncate text-xs" style={{ color: "var(--ptec-text-muted)" }}>
                                {s.sub}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>
        )}

        {q && (
          <div className="flex items-center gap-2 mt-3 px-1">
            <span className="text-[12px]" style={{ color: "var(--ptec-text-muted)" }}>
              {loading ? t("searchingFor") : t("resultsFor")}
            </span>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold"
              style={{
                background: "color-mix(in srgb, var(--ptec-brand) 8%, transparent)",
                color: "var(--ptec-brand)",
                border: "1px solid color-mix(in srgb, var(--ptec-brand) 20%, transparent)",
              }}
            >
              {q}
            </span>
            {loading && (
              <span
                aria-hidden="true"
                className="inline-block w-3 h-3 rounded-full animate-spin"
                style={{ border: "2px solid var(--ptec-border)", borderTopColor: "var(--ptec-brand)" }}
              />
            )}
          </div>
        )}
      </form>

      {/* SearchAdvancedModal renders its own <form> — must stay outside the search-bar form above (nested forms are invalid HTML).
          One control row. On phones it scrolls instead of wrapping, and it
          carries the Filter toggle that used to sit on a row of its own
          above the tabs — three stacked rows of controls became one. */}
      <div className="scroll-row mb-5 flex items-center gap-2 overflow-x-auto px-1 max-sm:-mx-[var(--page-gutter)] max-sm:px-[var(--page-gutter)] sm:mb-6 sm:flex-wrap sm:overflow-visible">
        {hasFacetValues && (
          <button
            type="button"
            onClick={() => setMobileFacetsOpen((v) => !v)}
            aria-expanded={mobileFacetsOpen}
            aria-haspopup="dialog"
            data-testid="facets-toggle"
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-[12.5px] font-semibold shadow-sm lg:hidden"
            style={{ background: "var(--ptec-bg-surface)", borderColor: "var(--ptec-border)", color: "var(--ptec-text-body)" }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            {t("filter")}
            {selectedFacetCount > 0 && (
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                style={{ background: "color-mix(in srgb, var(--ptec-brand) 12%, transparent)", color: "var(--ptec-brand)" }}
              >
                {selectedFacetCount}
              </span>
            )}
          </button>
        )}
        <SearchAdvancedModal
          physicalAvailabilityLive={physicalLive}
          currentQ={q}
          currentAuthor={filterAuthor}
          currentAdvisor={filterAdvisor}
          currentIsbn={filterIsbn}
          currentPublisher={filterPublisher}
          currentSubject={selections.subjects[0] ?? ""}
          currentLanguage={selections.langs[0] ?? ""}
          currentDepartment={filterDept}
          currentProgram={filterProgram}
          currentCohort={filterCohort}
          currentYear={selections.years[0] ?? ""}
          currentFormat={filterFormat}
          currentAvailability={selections.availability[0] ?? ""}
          currentViews={filterViews}
          currentDownloads={filterDownloads}
          currentRating={filterRating}
          categories={categories}
          languages={languages}
          departments={departments}
        />
        <label className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border border-divider bg-bg-surface px-3 text-[12.5px] font-semibold text-text-body shadow-sm">
          <span className="text-text-muted">{t("sortLabel")}</span>
          <select
            value={sort}
            onChange={(e) => handleSortChange(e.target.value)}
            className="h-7 cursor-pointer rounded-md bg-transparent text-base font-semibold text-text-heading outline-none focus-visible:ring-2 focus-visible:ring-focus-ring sm:text-[12.5px]"
            aria-label={t("sortLabel")}
          >
            <option value="relevance">{t("sortRelevance")}</option>
            <option value="newest">{t("sortNewest")}</option>
            <option value="oldest">{t("sortOldest")}</option>
            <option value="title">{t("sortTitle")}</option>
            <option value="views">{t("sortViews")}</option>
            <option value="downloads">{t("sortDownloads")}</option>
            <option value="rating">{t("sortRating")}</option>
          </select>
        </label>
        {/* Facet dimensions (type/subject/lang/year/availability) live in the
            sidebar as checkboxes; only modal-only fields get removable chips. */}
        {([
          ["author", filterAuthor, t("advFieldAuthor")],
          ["advisor", filterAdvisor, t("advFieldAdvisor")],
          ["isbn", filterIsbn, t("advFieldIsbn")],
          ["publisher", filterPublisher, t("advFieldPublisher")],
          ["dept", filterDept, t("advFieldDepartment")],
          ["program", filterProgram, t("advFieldProgram")],
          ["cohort", filterCohort, t("advFieldCohort")],
          ["format", filterFormat, t("advFieldFormat")],
          ["views", filterViews, t("advFieldViews")],
          ["downloads", filterDownloads, t("advFieldDownloads")],
          ["rating", filterRating, t("advFieldRating")],
        ] as const).map(([key, value, label]) =>
          value ? (
            <span
              key={key}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full pl-3 pr-1.5 py-1 text-[12px] font-medium"
              style={{ background: "var(--ptec-bg-body)", border: "1px solid var(--ptec-border)", color: "var(--ptec-text-body)" }}
            >
              {label}: {value}
              <button
                type="button"
                onClick={() => removeFilter(key)}
                aria-label={t("removeFilter", { label })}
                className="flex items-center justify-center w-4 h-4 rounded-full cursor-pointer transition-colors hover:bg-[color-mix(in_srgb,var(--ptec-border)_80%,transparent)]"
              >
                <Icon name="x" className="text-[9px]" />
              </button>
            </span>
          ) : null,
        )}
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={clearFilters}
            className="shrink-0 text-[12px] font-semibold cursor-pointer hover:underline underline-offset-2"
            style={{ color: "var(--ptec-text-muted)" }}
          >
            {t("clearFilters")}
          </button>
        )}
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
      </div>

      {/* ── Results region: facet sidebar + main column ─────────────────── */}
      <div className={hasFacetValues ? "lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start lg:gap-8" : undefined}>
      {/* Facets: a sidebar from lg, a bottom sheet below it — and only ever
          ONE SearchFacets instance, chosen by media query rather than hidden
          by CSS, so each checkbox exists once (the e2e spec addresses them by
          data-facet-* and a second copy would make that ambiguous). The one
          exception is the server HTML and the hydration render, which cannot
          know the viewport (useFacetPlacement): there the sidebar markup is
          shown from lg by a breakpoint, and on a phone the sheet takes over
          once hydrated. The sheet stays open while facets are toggled — they
          are multi-select — and says live how many results the choice
          leaves. */}
      {hasFacetValues && facetCounts && facetPlacement !== "sheet" && (
        <aside className={`${facetPlacement === "css" ? "hidden lg:block " : ""}lg:sticky lg:top-24`} aria-label={t("filter")}>
          <SearchFacets
            facetCounts={facetCounts}
            showTypes={effectiveType === "all"}
            showYears={activeScope !== "physical"}
            selectedCount={selectedFacetCount}
            onToggle={toggleFacet}
            onClearAll={clearFilters}
          />
        </aside>
      )}
      {hasFacetValues && facetCounts && facetPlacement === "sheet" && (
        <GlassSheet
          open={mobileFacetsOpen}
          onClose={closeFacets}
          title={t("filter")}
          closeLabel={tNav("close")}
          footer={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={clearFilters}
                disabled={selectedFacetCount === 0}
                className="flex min-h-12 flex-1 items-center justify-center rounded-2xl border border-divider px-4 text-[14px] font-semibold text-text-body transition-colors hover:bg-glass-selected disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t("clearFilters")}
              </button>
              <button
                type="button"
                onClick={closeFacets}
                className="flex min-h-12 flex-[1.4] items-center justify-center rounded-2xl bg-brand px-4 text-[14px] font-semibold text-brand-contrast transition-colors hover:bg-brand-hover"
              >
                {t("showResults", { count: counts?.total ?? 0 })}
              </button>
            </div>
          }
        >
          <SearchFacets
            facetCounts={facetCounts}
            showTypes={effectiveType === "all"}
            showYears={activeScope !== "physical"}
            selectedCount={selectedFacetCount}
            onToggle={toggleFacet}
            onClearAll={clearFilters}
            variant="sheet"
          />
        </GlassSheet>
      )}
      <div className="min-w-0">

      {/* ── Scope: which library (Phase 9.2) ────────────────────────────
          All · Digital library · Physical library: links, like the chips
          below — each is a different search with its own address, so it is
          not a tablist, and (9.3) it works without JavaScript; the current
          one is aria-current. A count is shown only when the answer ran every
          leg (a blended one); on a narrowed answer the other scopes' counts
          are unknown, and a blank is honest where a 0 is not. */}
      {q && (hasResults || loading || activeScope !== "all" || partial.length > 0) && (
        <nav aria-label={t("scopeLabel")} className="mb-3">
          <div className="flex flex-wrap gap-2">
          {SCOPE_IDS.map((scope) => {
            const isActive = scope === activeScope;
            const cnt = scopeCount(scope);
            return (
              <Link
                key={scope}
                href={scopeHref(scope)}
                prefetch={false}
                aria-current={isActive ? "true" : undefined}
                className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-[13px] font-semibold transition-colors ${
                  isActive
                    ? "border-brand bg-brand text-brand-contrast"
                    : "border-divider bg-bg-surface text-text-body hover:border-brand/40 hover:text-brand"
                }`}
              >
                {t(SCOPE_LABEL_KEY[scope])}
                {!loading && cnt != null && cnt > 0 && (
                  <span className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums ${isActive ? "bg-white/20" : "bg-bg-body text-text-muted"}`}>
                    {cnt > 999 ? "999+" : cnt}
                  </span>
                )}
              </Link>
            );
          })}
          </div>
        </nav>
      )}

      {/* ── Type chips: narrow the Digital library ──────────────────────── */}
      {q && activeScope !== "physical" && (hasResults || loading) && (
        <div
          className="mb-6 flex items-center gap-1 overflow-x-auto pb-1"
          style={{ borderBottom: "1px solid var(--ptec-border)" }}
        >
          {DIGITAL_TYPE_IDS.map((tabId) => {
            const isActive = tabId === activeType;
            const cnt = countFor(tabId);
            // Keep the active chip visible even at 0 (a facet may have zeroed
            // it) so the user can still switch away from it.
            if (!loading && cnt === 0 && !isActive) return null;
            return (
              <Link
                key={tabId}
                href={typeHref(tabId)}
                prefetch={false}
                aria-current={isActive ? "true" : undefined}
                className="flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2 text-[13px] font-semibold transition-all duration-150 cursor-pointer"
                style={{
                  color: isActive ? "var(--ptec-brand)" : "var(--ptec-text-muted)",
                  borderBottom: isActive ? "2px solid var(--ptec-brand)" : "2px solid transparent",
                  marginBottom: -1,
                }}
              >
                {t(TAB_LABEL_KEY[tabId])}
                {!loading && cnt > 0 && (
                  <span
                    className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                    style={{
                      background: isActive
                        ? "color-mix(in srgb, var(--ptec-brand) 12%, transparent)"
                        : "var(--ptec-bg-body)",
                      color: isActive ? "var(--ptec-brand)" : "var(--ptec-text-muted)",
                    }}
                  >
                    {cnt > 99 ? "99+" : cnt}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      )}

      {/* ── Loading skeleton ─────────────────────────────────────────────
          The same grid as <ResultCard>, so results land where the skeleton
          stood: cover + lines, then the action row (full width on phones,
          under the text from sm). */}
      {loading && (
        <div className="space-y-3" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-3 rounded-[14px] p-3.5 animate-pulse sm:gap-x-3.5 sm:p-4"
              style={{ background: "var(--ptec-bg-surface)", border: "1px solid var(--ptec-border)" }}
            >
              <div className="h-[76px] w-14 shrink-0 rounded-lg sm:row-span-2 sm:h-16 sm:w-12" style={{ background: "var(--ptec-border)" }} />
              <div className="space-y-2 py-1">
                <div className="h-3 w-1/5 rounded" style={{ background: "var(--ptec-border)" }} />
                <div className="h-4 w-3/4 rounded" style={{ background: "var(--ptec-border)" }} />
                <div className="h-3 w-1/3 rounded" style={{ background: "var(--ptec-border)" }} />
                <div className="h-3 w-full rounded" style={{ background: "var(--ptec-border)" }} />
              </div>
              <div className="col-span-2 flex gap-2 sm:col-span-1 sm:col-start-2">
                {[0, 1, 2].map((j) => (
                  <div key={j} className="h-10 w-20 rounded-xl sm:h-8 sm:w-16 sm:rounded-lg" style={{ background: "var(--ptec-border)" }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Partial: a collection that could not be searched is SAID ──── */}
      {partial.length > 0 && !loading && !error && (
        <p role="status" className="mb-4 rounded-[14px] border border-warning-line bg-warning-soft px-4 py-3 text-[13px] text-warning-text">
          {t("partialNotice", { collections: partial.map((leg) => t(PARTIAL_LABEL[leg] ?? "partialPageText")).join(", ") })}
        </p>
      )}

      {/* ── Error ─────────────────────────────────────────────────────── */}
      {error && !loading && (
        <div
          role="alert"
          className="rounded-[14px] p-5 text-center text-[13px]"
          style={{ background: "var(--ptec-bg-surface)", border: "1px solid var(--ptec-border)", color: "var(--ptec-text-muted)" }}
        >
          {error}
        </div>
      )}

      {/* ── Found inside PDFs — LEADING placement ─────────────────────
          Nothing matched by title, author or subject, but the words are in the
          documents. This is the single case full-text search exists for, so it
          gets the top of the page and an explanation rather than being left
          below an empty results area. */}
      {onlyInside && !error && (
        <section className="mb-8" aria-labelledby="only-inside-heading">
          <div
            className="mb-3 rounded-[14px] border p-4"
            style={{ background: "var(--ptec-bg-surface)", borderColor: "var(--ptec-border)" }}
          >
            <p
              id="only-inside-heading"
              className="text-[15px] font-semibold"
              style={{ color: "var(--ptec-text-heading)" }}
            >
              {t("onlyInsideTitle", { query: q })}
            </p>
            <p className="mt-1 text-[13px]" style={{ color: "var(--ptec-text-muted)" }}>
              {t("onlyInsideBody")}
            </p>
          </div>
          {pageHitCards()}
        </section>
      )}

      {/* ── No results ────────────────────────────────────────────────── */}
      {noResults && !error && (
        <div
          className="rounded-[14px] p-8 text-center"
          style={{ background: "var(--ptec-bg-surface)", border: "1px solid var(--ptec-border)" }}
        >
          <p className="text-[15px] font-semibold mb-1" style={{ color: "var(--ptec-text-heading)" }}>
            {t("noResultsTitle", { query: q })}
          </p>
          <p className="text-[13px]" style={{ color: "var(--ptec-text-muted)" }}>
            {t("noResultsBody")}
          </p>
          {(relatedSubjects.length > 0 || popularSearches.length > 0) && (
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {(relatedSubjects.length > 0 ? relatedSubjects : popularSearches).slice(0, 6).map((term) => (
                <Link
                  key={term}
                  href={`/search?q=${encodeURIComponent(term)}`}
                  prefetch={false}
                  className="rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors hover:border-brand/40 hover:text-brand"
                  style={{ borderColor: "var(--ptec-border)", color: "var(--ptec-text-body)" }}
                >
                  {term}
                </Link>
              ))}
            </div>
          )}
          {popularResources.length > 0 && (
            <div className="mx-auto mt-5 max-w-md space-y-2 text-left">
              <p className="text-center text-[11px] font-bold uppercase tracking-[0.12em]" style={{ color: "var(--ptec-text-muted)" }}>
                {t("popularResources")}
              </p>
              {popularResources.slice(0, 3).map((item) => (
                <Link
                  key={`${item.type}-${item.id}`}
                  href={item.url}
                  onClick={() => trackSearchClick(item, q, "no-results-popular")}
                  className="block rounded-xl border px-3 py-2 text-[13px] font-semibold transition-colors hover:border-brand/40 hover:text-brand"
                  style={{ borderColor: "var(--ptec-border)", color: "var(--ptec-text-heading)" }}
                >
                  {item.title}
                </Link>
              ))}
            </div>
          )}
          <Link
            href="/books"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-semibold text-brand-contrast transition hover:opacity-90"
            style={{ background: "var(--ptec-brand)" }}
          >
            {t("browseLibrary")}
          </Link>
        </div>
      )}
      {/* Nothing in the catalogue matched — the assistant reads the texts,
          which is exactly the second opinion this reader needs. */}
      {noResults && !error && (
        <div className="mt-4">
          <AskLibraryCard query={q} />
        </div>
      )}

      {/* ── Closest-matches notice (typo-tolerant fallback) ───────────── */}
      {!loading && hasResults && fuzzy && (
        <div
          className="mb-5 rounded-[14px] px-4 py-3 text-[13px]"
          style={{
            background: "color-mix(in srgb, var(--ptec-brand) 8%, var(--ptec-bg-surface))",
            border: "1px solid color-mix(in srgb, var(--ptec-brand) 25%, var(--ptec-border))",
            color: "var(--ptec-text-body)",
          }}
        >
          {t("fuzzyNotice", { query: q })}
        </div>
      )}

      {/* ── Results ───────────────────────────────────────────────────── */}
      {!loading && hasResults && (
        <>
          {/* ONE list, whatever the scope: across collections it is ranked
              by relevance alone, with a record the reader named first
              (compareAcrossCollections); each card's badge says what it is. */}
          <div className="space-y-2.5">
            {results!.map((r) => (
              <ResultCard key={`${r.type}-${r.id}`} result={r} query={q} />
            ))}
          </div>

          {/* A link to the next page, so a reader without JavaScript can
              follow it (9.3); with JavaScript the click is taken over and
              the page APPENDS in place, without a navigation. */}
          {hasMore && (
            <div className="mt-6 flex justify-center">
              <Link
                href={nextPageHref()}
                prefetch={false}
                onClick={(e) => {
                  e.preventDefault();
                  if (!loadingMore) setPage((p) => p + 1);
                }}
                aria-disabled={loadingMore || undefined}
                aria-busy={loadingMore}
                className="rounded-xl border px-6 py-2.5 text-[13px] font-semibold transition-all cursor-pointer hover:opacity-80 aria-disabled:cursor-wait aria-disabled:opacity-60"
                style={{
                  background: "var(--ptec-bg-surface)",
                  borderColor: "var(--ptec-border)",
                  color: "var(--ptec-text-body)",
                }}
              >
                {t("loadMore")}
              </Link>
            </div>
          )}

          <div className="mt-8">
            <AskLibraryCard query={q} />
          </div>
        </>
      )}
      {/* ── Found inside PDFs — trailing placement ────────────────────
          Some titles already matched, so these are supplementary. */}
      {!loading && showsPageHits && pageHits.length > 0 && !onlyInside && (
        <section className="mt-8" aria-labelledby="page-hits-heading">
          <h3
            id="page-hits-heading"
            className="mb-2 text-[12px] font-bold uppercase tracking-[0.08em]"
            style={{ color: "var(--ptec-text-muted)" }}
          >
            {t("foundInside")}
          </h3>
          {pageHitCards()}
        </section>
      )}

      </div>
      </div>

      {/* ── Idle / empty state ────────────────────────────────────────── */}
      {!q && (
        <div
          className="relative mx-auto max-w-3xl overflow-hidden rounded-2xl"
          style={{ border: "1.5px dashed var(--ptec-border)", background: "var(--ptec-bg-surface)" }}
        >
          <div
            className="absolute inset-0 opacity-[0.03]"
            style={{
              backgroundImage: `linear-gradient(var(--ptec-brand) 1px, transparent 1px), linear-gradient(90deg, var(--ptec-brand) 1px, transparent 1px)`,
              backgroundSize: "32px 32px",
            }}
          />

          <div className="relative flex flex-col items-center gap-6 px-5 py-10 text-center sm:gap-7 sm:px-6 sm:py-16">
            <div
              className="flex items-center justify-center w-14 h-14 rounded-2xl shadow-sm"
              style={{
                background: "color-mix(in srgb, var(--ptec-brand) 8%, transparent)",
                border: "1px solid color-mix(in srgb, var(--ptec-brand) 15%, transparent)",
              }}
            >
              <Icon
                name="search"
                className="text-[24px]"
                style={{ color: "var(--ptec-brand)", opacity: 0.6 } as React.CSSProperties}
              />
            </div>

            <div className="max-w-xs">
              <p className="text-[17px] font-bold mb-2" style={{ color: "var(--ptec-text-heading)" }}>
                {t("idleTitle")}
              </p>
              <p className="text-[13px] leading-relaxed" style={{ color: "var(--ptec-text-muted)" }}>
                {t("idleBody")}
              </p>
            </div>

            {/* Recent searches */}
            {recentSearches.length > 0 && (
              <div className="flex flex-col items-center gap-3 w-full max-w-sm">
                <div className="flex items-center justify-between w-full">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em]" style={{ color: "var(--ptec-text-muted)" }}>
                    {t("recentSearches")}
                  </p>
                  <button
                    type="button"
                    onClick={() => { clearRecentSearches(); setRecentSearches([]); }}
                    className="text-[10px] font-semibold cursor-pointer hover:underline underline-offset-2"
                    style={{ color: "var(--ptec-text-muted)" }}
                  >
                    {t("clear")}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 justify-center">
                  {recentSearches.map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full text-[12.5px] font-medium"
                      style={{ background: "var(--ptec-bg-body)", color: "var(--ptec-text-body)", border: "1px solid var(--ptec-border)" }}
                    >
                      <button
                        type="button"
                        onClick={() => router.push(`/search?q=${encodeURIComponent(s)}`)}
                        className="cursor-pointer"
                      >
                        {s}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRecentSearches(removeRecentSearch(s))}
                        aria-label={t("removeRecent", { term: s })}
                        className="flex items-center justify-center w-4 h-4 rounded-full cursor-pointer transition-colors hover:bg-[color-mix(in_srgb,var(--ptec-border)_80%,transparent)]"
                      >
                        <Icon name="x" className="text-[9px]" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Suggestion chips — popular searches when we have data, curated list otherwise */}
            <div className="flex flex-col items-center gap-3 w-full max-w-sm">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em]" style={{ color: "var(--ptec-text-muted)" }}>
                {popularSearches.length > 0 ? t("suggestPopular") : t("trying")}
              </p>
              <div className="flex flex-wrap gap-2 justify-center">
                {(popularSearches.length > 0 ? popularSearches : SUGGESTIONS).map((s) => (
                  <Link
                    key={s}
                    href={`/search?q=${encodeURIComponent(s)}`}
                    prefetch={false}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-[12.5px] font-medium transition-all duration-150 cursor-pointer active:scale-95"
                    style={{
                      background: "color-mix(in srgb, var(--ptec-brand) 7%, transparent)",
                      color: "var(--ptec-brand)",
                      border: "1px solid color-mix(in srgb, var(--ptec-brand) 20%, transparent)",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = "color-mix(in srgb, var(--ptec-brand) 14%, transparent)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = "color-mix(in srgb, var(--ptec-brand) 7%, transparent)";
                    }}
                  >
                    <Icon name="search" className="text-[10px] opacity-60" />
                    {s}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
