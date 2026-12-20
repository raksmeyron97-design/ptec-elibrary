// app/catalogs/page.tsx
import { Link } from "@/i18n/navigation";
import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { CATALOG_SCAN_CAP, type CatalogBook, type CopyStatusRow } from "@/lib/catalog";
import { pagedScan } from "@/lib/db/paged-scan";
import CatalogSearchForm from "@/components/ui/search/CatalogSearchForm";
import RequestBookButton from "@/components/ui/books/RequestBookButton";
import LibraryAccountStrip from "@/components/ui/books/LibraryAccountStrip";
import CatalogAvailabilityNotice from "@/components/ui/books/CatalogAvailabilityNotice";
import { resolveLibraryStatus } from "@/lib/about/status";
import Pagination from "@/components/ui/core/Pagination";
import { ClientNavWrapper } from "@/components/ui/books/ClientNavWrapper";
import { PAGE_SIZE_OPTIONS, resolvePageSize } from "@/lib/pagination";
import { getTranslations } from 'next-intl/server';
import {
  buildListingMetadata,
  isPageOutOfRange,
  parsePageParam,
} from "@/lib/seo/listing-metadata";
import { getSiteConfig, getOrgIdentity } from "@/lib/system-settings/config";
import { getCollectionStats } from "@/lib/collection-stats";
import { chooseCountLabel } from "@/lib/listing-count";
import { catalogSearchLegs, parseSearchScope, type CatalogSearchScope } from "@/lib/catalogs/search-scope";
import {
  computeFacets,
  canonicalLanguage,
  facetPointOf,
  languageLabelKey,
  languageSpellings,
  matchesSelection,
  tabulateFacets,
  type FacetCell,
  type FacetSelection,
  type FacetSourceRow,
} from "@/lib/catalogs/facets";
import HubIntro from "@/components/seo/HubIntro";
import CatalogHero, { CATALOG_CONTAINER } from "@/components/ui/books/listing/CatalogHero";
import VisitCard, { type VisitInfo } from "@/components/ui/books/listing/VisitCard";
import { parseCatalogSubject, subjectPill } from "@/lib/catalogs/subject-label";
import { listingNumber } from "@/lib/books/listing";
import { plusJakarta } from "@/app/fonts";
import Image from "next/image";
import { BookOpen } from "lucide-react";
import MobileFilterSheet from "@/components/ui/books/MobileFilterSheet";
import FilterPanel from "@/components/ui/books/listing/FilterPanel";
import ResultsToolbar from "@/components/ui/books/listing/ResultsToolbar";
import ResultsGrid from "@/components/ui/books/listing/ResultsGrid";
import HelpBand from "@/components/ui/books/listing/HelpBand";
import BorrowTile from "@/components/ui/books/listing/BorrowTile";
import AvailabilitySwitch from "@/components/ui/books/listing/AvailabilitySwitch";
import PhysicalCard, { type PhysicalCardLabels } from "@/components/ui/books/listing/PhysicalCard";
import CatalogFilterSections, {
  type CatalogFilterLabels,
  type CatalogFilterModel,
} from "@/components/ui/books/listing/CatalogFilterSections";
import { GHOST_ON_NAVY } from "@/components/ui/books/listing/EbooksHero";
import { toPhysicalCardData } from "@/lib/catalogs/card-data";
import "@/components/ui/books/listing/listing-motion.css";
import "./catalogs.css";
import PageJsonLd from "@/components/seo/PageJsonLd";

export const revalidate = 3600;

type SearchParams = {
  q?:           string;
  /** "Search in" — which fields `q` is matched against (lib/catalogs/search-scope.ts). */
  in?:          string;
  category?:    string;
  language?:    string;
  availability?:string;   // "available" | "all"
  page?:        string;
  sort?:        string;
  size?:        string;
};

export async function generateMetadata({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<SearchParams>;
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  // Independent reads start together — the shape /journals already uses.
  // getCollectionStats() is cached under the "collection-stats" tag and is
  // already read by this page's body, so it costs no extra query and no extra
  // latency here.
  const [params, { locale }, stats, org] = await Promise.all([
    searchParams,
    routeParams,
    getCollectionStats(),
    getOrgIdentity(),
  ]);
  const page = parsePageParam(params.page);
  const t = await getTranslations({ locale, namespace: "catalogs" });
  return buildListingMetadata({
    org,
    path: "/catalogs",
    locale,
    title: t("metaTitle"),
    description: t("metaDescription"),
    page,
    // Unlike its siblings this listing does NOT clamp — it ranges past the
    // end and renders an empty grid, which was indexable and self-canonical
    // for every ?page=N (verified: /catalogs?page=50 listed 0 of 6 books).
    outOfRange: isPageOutOfRange(page, stats?.physicalCatalogs, resolvePageSize(params.size)),
    hasFilters: !!(
      params.q ||
      params.in ||
      params.category ||
      params.language ||
      params.availability ||
      params.sort ||
      params.size
    ),
  });
}

// ── Fetch ──────────────────────────────────────────────────────────────────────
type PublicCatalogBook = CatalogBook & { catalog_copies: CopyStatusRow[] };

type PublicClient = ReturnType<typeof createPublicClient>;
type CandidateRow = FacetSourceRow & { id: string; created_at: string | null; title: string };
type CatalogResult = {
  books: PublicCatalogBook[];
  total: number;
  page: number;
  /** A search's own facet cross-tab; null when browsing (the page reads the catalogue-wide one). */
  facetCells: FacetCell[] | null;
};

const SORTS = {
  newest:    { column: "created_at",       asc: false },
  oldest:    { column: "created_at",       asc: true  },
  title_asc: { column: "title",            asc: true  },
  available: { column: "copies_available", asc: false },
} as const;
type SortKey = keyof typeof SORTS;

const parseSort = (raw: string | undefined): SortKey =>
  raw && Object.hasOwn(SORTS, raw) ? (raw as SortKey) : "newest";

/**
 * The listing's inputs, normalised once. The cache below is keyed on this
 * object, so `?in=` and no `in` at all — the same search — share one entry.
 */
type ListingQuery = {
  q: string;
  scope: CatalogSearchScope;
  sel: FacetSelection;
  sortKey: SortKey;
  page: number;
  pageSize: number;
};

function listingQuery(params: SearchParams): ListingQuery {
  return {
    q: params.q?.trim() ?? "",
    scope: parseSearchScope(params.in),
    sel: {
      category: params.category || undefined,
      language: canonicalLanguage(params.language) ?? undefined,
      availableOnly: params.availability === "available",
    },
    sortKey: parseSort(params.sort),
    page: Math.max(1, Number(params.page) || 1),
    pageSize: resolvePageSize(params.size),
  };
}

const titleCollator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

function compareCandidates(sortKey: SortKey) {
  return (a: CandidateRow, b: CandidateRow): number => {
    let d: number;
    switch (sortKey) {
      case "oldest":    d = (a.created_at ?? "").localeCompare(b.created_at ?? ""); break;
      case "title_asc": d = titleCollator.compare(a.title, b.title); break;
      case "available": d = (b.copies_available ?? 0) - (a.copies_available ?? 0); break;
      default:          d = (b.created_at ?? "").localeCompare(a.created_at ?? "");
    }
    // Stable across pages: every sort ends in the record id.
    return d || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  };
}

/**
 * Search without putting the matches in the URL.
 *
 * DDC matches used to be collected by pre-query and spliced into the listing
 * query as `id.in.(…)`. DDC is matched as a substring, so with the PMB
 * catalogue a short query matches hundreds of records: measured against the
 * local stack (same Kong 2.8.1 / PostgREST v14.17 as production), "37" spliced
 * 497 ids into a 19,606-character URL and Kong answered 414 — whose error path
 * renders "No books found" — and "3" was clipped at 1,000 ids before it got
 * that far. Each leg is now read in full a page at a time, the union is sorted
 * here, and only the visible page's records are fetched by id.
 *
 * Which columns a query searches is `catalogSearchLegs()`'s decision
 * (lib/catalogs/search-scope.ts), including how keywords and copy barcodes
 * are matched (whole, each in a leg of its own).
 *
 * The legs do NOT apply the category/language/availability filters: the
 * candidates are the query's whole answer, so they can also say how many of
 * them each facet would leave. The filters are applied here with
 * `matchesSelection()`, the same predicate the counts use — so a count can
 * never disagree with the result it links to.
 *
 * The first leg is the search; if it fails the search fails, loudly — a
 * thrown error reaches the error boundary instead of being cached for an hour
 * as "No books found". The legs after it widen the result, and their failure
 * narrows it rather than emptying it.
 */
async function searchCatalogBooks(supabase: PublicClient, o: ListingQuery): Promise<CatalogResult> {
  const legs = catalogSearchLegs(o.q, o.scope);
  // Nothing searchable in this scope (an ISBN search with no digits in it).
  if (legs.length === 0) return { books: [], total: 0, page: o.page, facetCells: [] };

  const results = await Promise.all(
    legs.map((leg) =>
      pagedScan<CandidateRow>((from, to) => {
        // A barcode is a copy's: its leg reads the record through its copies
        // (inner join), and the embedded copy rows are ignored.
        const base = supabase
          .from("catalog_books")
          .select(leg.kind === "barcode"
            ? "id, created_at, title, copies_available, category, language, catalog_copies!inner(barcode)"
            : "id, created_at, title, copies_available, category, language")
          .eq("is_active", true);
        const matched =
          leg.kind === "or" ? base.or(leg.filter)
          : leg.kind === "ilike" ? base.ilike(leg.column, leg.pattern)
          : leg.kind === "keyword" ? base.contains("keywords", leg.literal)
          : base.ilike("catalog_copies.barcode", leg.barcode);
        return matched.order("id", { ascending: true }).range(from, to);
      }, CATALOG_SCAN_CAP),
    ),
  );

  const [primary] = results;
  if (primary.error || primary.truncated) {
    throw new Error(`[catalogs] search failed: ${primary.error?.message ?? "scan cap reached"}`);
  }
  const byId = new Map<string, CandidateRow>();
  for (const leg of results) {
    if (leg.error || leg.truncated) {
      console.error("[catalogs] search leg skipped:", leg.error?.message ?? "scan cap reached");
      continue;
    }
    for (const r of leg.data) byId.set(r.id, r);
  }

  const candidates = [...byId.values()];
  const ordered = candidates
    .filter((r) => matchesSelection(facetPointOf(r), o.sel))
    .sort(compareCandidates(o.sortKey));
  const from = (o.page - 1) * o.pageSize;
  const pageIds = ordered.slice(from, from + o.pageSize).map((r) => r.id);
  const facetCells = tabulateFacets(candidates);
  if (pageIds.length === 0) return { books: [], total: ordered.length, page: o.page, facetCells };

  const { data, error } = await supabase
    .from("catalog_books")
    .select("*, catalog_copies(status)")
    .in("id", pageIds);
  if (error) throw new Error(`[catalogs] search page read failed: ${error.message}`);
  const rank = new Map(pageIds.map((id, i) => [id, i]));
  const books = ((data ?? []) as PublicCatalogBook[]).sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  return { books, total: ordered.length, page: o.page, facetCells };
}

const fetchCatalogBooks = unstable_cache(
  async (o: ListingQuery): Promise<CatalogResult> => {
    const supabase = createPublicClient();
    if (o.q) return searchCatalogBooks(supabase, o);

    // Browsing: SQL filters, sorts and pages. Copy statuses ride along so
    // availability is computed from real copy rows, not the denormalised
    // counters. The id tie-break matters: the PMB import wrote its records
    // in batches, and rows inserted by one statement share `created_at`
    // exactly — without it "newest" could show a record on two pages and
    // another on none.
    const { column, asc } = SORTS[o.sortKey];
    const from = (o.page - 1) * o.pageSize;
    let query = supabase
      .from("catalog_books")
      .select("*, catalog_copies(status)", { count: "exact" })
      .eq("is_active", true)
      .order(column, { ascending: asc })
      .order("id", { ascending: true })
      .range(from, from + o.pageSize - 1);

    // The same question the facet counts ask (matchesSelection): category
    // exactly; language as any stored spelling of the code — each an
    // `ilike` with no wildcard, i.e. case-insensitive equality, from a fixed
    // list, never from the URL.
    if (o.sel.category) query = query.eq("category", o.sel.category);
    if (o.sel.language) {
      const spellings = languageSpellings(o.sel.language);
      query = spellings
        ? query.or(spellings.map((v) => `language.ilike.${v}`).join(","))
        : query.eq("language", o.sel.language);
    }
    if (o.sel.availableOnly) query = query.gt("copies_available", 0);

    const { data, error, count } = await query;
    if (error) throw new Error(`[catalogs] listing read failed: ${error.message}`);
    return { books: (data ?? []) as PublicCatalogBook[], total: count ?? 0, page: o.page, facetCells: null };
  },
  ["catalog-books-query-v2"],
  { revalidate: 3600, tags: ["catalog_books"] }
);

/**
 * Facet counts for the whole catalogue, as a cross-tab of a few dozen cells
 * (lib/catalogs/facets.ts). Paged: a one-shot select saw an arbitrary 1,000
 * records, so a category held only by records past them never became a chip.
 * A failed read THROWS so it is not cached; the page then renders no counts
 * rather than zeros.
 */
const fetchFacetCells = unstable_cache(
  async (): Promise<FacetCell[]> => {
    const supabase = createPublicClient();
    const scan = await pagedScan<FacetSourceRow>(
      (from, to) =>
        supabase
          .from("catalog_books")
          .select("category, language, copies_available")
          .eq("is_active", true)
          .order("id", { ascending: true })
          .range(from, to),
      CATALOG_SCAN_CAP,
    );
    if (scan.error || scan.truncated) {
      throw new Error(`[catalogs] facet read failed: ${scan.error?.message ?? "scan cap reached"}`);
    }
    return tabulateFacets(scan.data);
  },
  ["catalog-facet-cells"],
  { revalidate: 3600, tags: ["catalog_books"] }
);

// ── Helpers ───────────────────────────────────────────────────────────────────
/**
 * A listing URL with `overrides` applied. Without `base` it is the
 * locale-less path the locale-aware <Link> expects; the hero's pills
 * navigate through FilterLink, which takes the prefixed `basePath`.
 */
function buildHref(sp: SearchParams, overrides: Partial<SearchParams>, base = "/catalogs") {
  const merged = { ...sp, ...overrides };
  const p = new URLSearchParams();
  Object.entries(merged).forEach(([k, v]) => { if (v) p.set(k, v); });
  const qs = p.toString();
  return `${base}${qs ? `?${qs}` : ""}`;
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default async function CatalogsPage({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<SearchParams>;
  params: Promise<{ locale: string }>;
}) {
  const [params, { locale }] = await Promise.all([searchParams, routeParams]);
  const otherLocale = locale === "km" ? "en" : "km";
  const [t, tOther, tNav, tBooks] = await Promise.all([
    getTranslations("catalogs"),
    getTranslations({ locale: otherLocale, namespace: "catalogs" }),
    getTranslations("nav"),
    getTranslations("books"),
  ]);
  const basePath = locale === "km" ? "/km/catalogs" : "/catalogs";
  const query = listingQuery(params);
  const [{ books, total, page, facetCells }, catalogueCells, cfg, stats] = await Promise.all([
    fetchCatalogBooks(query),
    // A search tabulates its own candidates; only browsing needs the whole catalogue's.
    query.q
      ? Promise.resolve(null)
      : fetchFacetCells().catch((e: unknown) => {
          console.error(e instanceof Error ? e.message : e);
          return null;
        }),
    getSiteConfig(),
    getCollectionStats(),
  ]);
  // null = the counts could not be read: render no numbers, never zeros.
  const cells = facetCells ?? catalogueCells;
  const facets = cells ? computeFacets(cells, query.sel) : null;

  const pageSize   = query.pageSize;
  const totalPages = Math.ceil(total / pageSize);
  const hasFilters = !!(query.q || params.category || params.language || params.availability);
  // The collection is still being catalogued: no records AND nothing filtered
  // out. Search/filter/sort controls are useless against zero rows, so the
  // header collapses to the title and the empty state carries the visit info.
  // As soon as the first record is added this reverts to the normal layout.
  const catalogEmpty = total === 0 && !hasFilters;

  // Physical catalog records are counted separately from digital resources
  // and are never folded into that total (lib/collection-stats.ts). The
  // denominator here is therefore stats.physicalCatalogs, never the digital
  // figure — mixing the two is the exact confusion this work removes.
  const countChoice = chooseCountLabel(total, stats?.physicalCatalogs ?? null, hasFilters);
  const countLabel =
    countChoice.kind === "none"
      ? null
      : countChoice.kind === "filtered"
        ? t("booksCountFiltered", { count: countChoice.count, total: countChoice.total })
        : t(countChoice.count === 1 ? "booksCount" : "booksCountPlural", { count: countChoice.count });

  const langLabel = (value: string) => t(`detail.${languageLabelKey(value)}`);

  // The selected category stays reachable even when the other filters leave
  // it nothing to count, so it can still be seen — and cleared — in place.
  const categoryFacets = [...(facets?.categories ?? [])];
  if (params.category && !categoryFacets.some((c) => c.value === params.category)) {
    categoryFacets.push({ value: params.category, count: 0 });
  }
  const sortKey = query.sortKey;
  const searchedIn = query.scope === "all" ? null : t(`scope.${query.scope}`);
  const km = locale === "km";
  const num = (n: number) => listingNumber(n, locale);
  const href = (overrides: Partial<SearchParams>) => buildHref(params, { ...overrides, page: undefined }, basePath);
  const from = total > 0 ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);
  const resultsId = "cat-results";
  // Loans, due dates and holds live in the Koha OPAC: the account block shows
  // on the landing view only. Once a reader is searching or filtering, the
  // results matter more, and every record page and the footer still link to
  // the account.
  const landing = !hasFilters && page === 1;

  // "Browse by subject": the Dewey classes ordered by how many records each
  // holds, each pill a link that sets the one `category` parameter.
  const subjectPills = categoryFacets
    .slice()
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    .map(({ value, count: n }) => ({
      key: value,
      label: subjectPill(parseCatalogSubject(value)),
      count: n,
      href: href({ category: value }),
      active: params.category === value,
    }));

  // The panel's subject rows: in class order (000 … 900), the shelves
  // outside the classes (fiction, textbooks) after them.
  const subjectRows = categoryFacets
    .map(({ value, count: n }) => ({ value, n, label: parseCatalogSubject(value) }))
    .sort((a, b) =>
      a.label.code && b.label.code
        ? a.label.code.localeCompare(b.label.code)
        : a.label.code
          ? -1
          : b.label.code
            ? 1
            : a.value.localeCompare(b.value),
    )
    .map(({ value, n, label }) => ({
      value,
      code: label.code,
      label: label.name,
      count: facets ? n : null,
      href: href({ category: value }),
    }));

  // "All" in the language rows: every record the other selections leave.
  const anyLanguage = cells
    ? cells.reduce((sum, c) => (matchesSelection(c, query.sel, "language") ? sum + c.count : sum), 0)
    : null;
  const availableNext = params.availability === "available" ? undefined : "available";

  const filterModel: CatalogFilterModel = {
    availability: { href: href({ availability: availableNext }), checked: params.availability === "available", count: facets?.available ?? null },
    subjectAll: { value: "", label: t("subjectAll"), count: facets?.anyCategory ?? null, href: href({ category: undefined }) },
    subjects: subjectRows,
    subject: params.category ?? "",
    languageAll: { value: "", label: t("allLanguages"), count: anyLanguage, href: href({ language: undefined }) },
    languages: (facets?.languages ?? []).map(({ value, count: n }) => ({
      value,
      label: langLabel(value),
      count: n,
      href: href({ language: value }),
    })),
    language: query.sel.language ?? "",
    keep: { q: params.q, in: params.in, availability: params.availability, sort: params.sort, size: params.size },
  };
  const filterLabels: CatalogFilterLabels = {
    availability: t("filterAvailability"),
    availableNow: t("availableNow"),
    subject: t("filterSubject"),
    subjectFind: t("subjectFind"),
    subjectNoMatch: t("subjectNoMatch"),
    subjectShowAll: t("subjectShowAll", { count: num(subjectRows.length) }),
    subjectShowFewer: t("subjectShowFewer"),
    language: t("filterLanguage"),
    apply: tBooks("applyFilters"),
  };
  const activeFilters = [params.category, params.language, params.availability].filter(Boolean).length;
  // Clear all keeps the search, the sort and the page size.
  const clearHref = href({ category: undefined, language: undefined, availability: undefined });
  // Keyed by the URL: a navigation from anywhere redraws the controls from it.
  const filtersKey = buildHref(params, {});

  // Sort — links, so it works without JavaScript and on a phone.
  const sortOptions = ([
    ["newest", t("sortNewest")],
    ["title_asc", t("sortTitleAsc")],
    ["available", t("sortAvailable")],
  ] as const).map(([value, label]) => ({ value, label, href: href({ sort: value === "newest" ? undefined : value }) }));

  const cardLabels: PhysicalCardLabels = {
    available: t("card.available"),
    askAtDesk: t("card.askAtDesk"),
    copies: t("card.copies"),
    callNo: t("card.callNo"),
    shelf: t("card.shelf"),
    details: t("card.details"),
    noAuthor: t("detail.noAuthorListed"),
    collection: t("card.collection"),
  };
  const records = books.map(toPhysicalCardData);

  // The phone's "Show 18 more": the next numbered page through the same
  // cached query this page renders.
  async function loadMoreRecords(nextPage: number) {
    "use server";
    const next = listingQuery({ ...params, page: String(Math.max(1, Math.floor(nextPage))) });
    const result = await fetchCatalogBooks(next);
    return result.books.map(toPhysicalCardData);
  }

  // Can I go there now? — the top bar's own status logic, server-seeded.
  const visit: VisitInfo = {
    initialStatus: resolveLibraryStatus(new Date(), cfg.hours.openingHoursSpec, cfg.hours.closures),
    spec: [...cfg.hours.openingHoursSpec],
    closures: cfg.hours.closures,
    hours: km ? cfg.hours.km : cfg.hours.en,
    address: km ? cfg.address.km : cfg.address.en,
    mapHref: cfg.links.mapPlace,
  };
  const visitLabels = {
    region: t("visitLabel"),
    hours: t("visitHours"),
    address: t("visitAddress"),
    opensNewTab: tNav("opensNewTab"),
  };

  return (
    <ClientNavWrapper>
      {/* The page's one JSON-LD document: the site graph (SEO Phase 4). */}
      <PageJsonLd />
    <div className={`${plusJakarta.variable} min-h-screen bg-bg-body font-ui`}>
      <CatalogHero
        locale={locale}
        otherLocale={otherLocale}
        labels={{
          home: tNav("home"),
          section: tNav("booksInLibrary"),
          title: t("navTitle"),
          eyebrow: tNav("booksInLibrary"),
          otherTitle: tOther("navTitle"),
          titleLead: t("heroTitleLead"),
          titleKey: t("heroTitleKey"),
          intro: t("heroIntro"),
          countLine: stats?.physicalCatalogs ? t("heroCountLine", { count: num(stats.physicalCatalogs) }) : null,
          browseBySubject: t("browseBySubject"),
        }}
        search={
          catalogEmpty ? null : (
            <CatalogSearchForm
              action={basePath}
              q={query.q}
              scope={query.scope}
              keep={{
                category: params.category,
                language: params.language,
                availability: params.availability,
                sort: params.sort,
                size: params.size,
              }}
            />
          )
        }
        visitCard={
          <VisitCard
            placement="hero"
            locale={km ? "km" : "en"}
            visit={visit}
            labels={visitLabels}
            account={!hasFilters && page === 1 && <LibraryAccountStrip />}
          />
        }
        subjects={
          catalogEmpty || subjectPills.length === 0
            ? null
            : {
                all: {
                  label: t("all"),
                  count: facets ? facets.anyCategory : null,
                  href: href({ category: undefined }),
                  active: !params.category,
                },
                pills: subjectPills,
              }
        }
      />

      <div className={`${CATALOG_CONTAINER} pb-12 pt-6 md:pt-10 lg:pb-20`}>
        <HubIntro hub="catalogs" locale={locale} show={landing} className="mb-8" />

        {catalogEmpty ? (
          <EmptyCatalog t={t} locale={locale} cfg={cfg} />
        ) : (
          <>
            <MobileFilterSheet
              sections={
                <CatalogFilterSections key={filtersKey} action={basePath} model={filterModel} labels={filterLabels} locale={locale} idPrefix="cat-sheet" />
              }
              toolbarEnd={
                <AvailabilitySwitch
                  key={filtersKey}
                  href={filterModel.availability!.href}
                  checked={filterModel.availability!.checked}
                  label={t("availableSwitchShort")}
                  locale={locale}
                  compact
                />
              }
              activeCount={activeFilters}
              clearHref={clearHref}
              countLabel={countLabel ?? ""}
              showLabel={t("sheetShow", { count: total, n: num(total) })}
              sortOptions={sortOptions}
              activeSort={sortKey}
              sortLabel={t("sortGroupLabel")}
            />

            <div className="lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start lg:gap-7">
              <FilterPanel
                title={tBooks("filtersAction")}
                asideLabel={t("filtersLabel")}
                clearAll={tBooks("clearAll")}
                clearHref={activeFilters > 0 ? clearHref : null}
              >
                <CatalogFilterSections key={filtersKey} action={basePath} model={filterModel} labels={filterLabels} locale={locale} idPrefix="cat-panel" />
              </FilterPanel>

              <section aria-labelledby="cat-results-title" className="min-w-0">
                <ResultsToolbar
                  titleId="cat-results-title"
                  sortOptions={sortOptions}
                  activeSort={sortKey}
                  showing={total > 0 ? t("toolbarShowing", { from: num(from), to: num(to), total: num(total) }) : null}
                  count={num(total)}
                  noun={t("countNoun", { count: total })}
                  km={km}
                  sortLabel={t("sortGroupLabel")}
                  resultsId={resultsId}
                />
                {/* The filtered count against the whole catalogue, and what was searched. */}
                {countLabel && (hasFilters || query.q) && (
                  <p className="-mt-3 mb-5 text-[15px] text-text-muted" aria-live="polite">
                    {countLabel}
                    {query.q && (
                      <>
                        {" "}
                        {t("resultsFor")} <span className="font-semibold text-text-heading">&ldquo;{query.q}&rdquo;</span>
                      </>
                    )}
                  </p>
                )}

                {/* The copy counts on every card below are not live yet. */}
                <CatalogAvailabilityNotice text={t("availabilityNotice")} />

                {books.length === 0 ? (
                  /* Nothing on the shelf matches. Three ways on: loosen the search,
                     look in the digital library, or ask the library to get it. */
                  <div className="mt-6 flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-divider bg-bg-surface p-10 text-center">
                    <BookOpen aria-hidden className="mb-4 size-12 text-text-muted/40" strokeWidth={1.5} />
                    <h2 className="font-record text-[22px] font-bold text-text-heading">{t("noBooksFound")}</h2>
                    <p className="mt-2 max-w-sm text-[15px] text-text-muted">
                      {query.q ? t("emptyMatchQuery", { query: query.q }) : t("emptyHintFilters")}
                    </p>
                    {query.q && searchedIn && (
                      <p className="mt-1 max-w-sm text-[15px] text-text-muted">
                        {t("emptyScopedHint", { scope: searchedIn })}{" "}
                        <Link href={buildHref(params, { in: undefined, page: undefined })} className="font-semibold text-brand underline decoration-dotted underline-offset-2 hover:text-brand-hover">
                          {t("emptySearchAllFields")}
                        </Link>
                      </p>
                    )}
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                      <Link href="/catalogs" className="inline-flex min-h-11 items-center rounded-[10px] bg-brand px-6 text-[15px] font-semibold text-brand-contrast transition hover:bg-brand-hover">
                        {t("clearFilters")}
                      </Link>
                      {query.q && (
                        <Link
                          href={`/search?q=${encodeURIComponent(query.q)}`}
                          className="inline-flex min-h-11 items-center rounded-[10px] border border-divider px-5 text-[15px] font-semibold text-text-heading transition hover:bg-paper"
                        >
                          {t("emptySearchDigital")}
                        </Link>
                      )}
                      <RequestBookButton />
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mt-5">
                      <ResultsGrid
                        key={filtersKey}
                        id={resultsId}
                        labelledBy="cat-results-title"
                        source={{ kind: "catalog", load: loadMoreRecords, page, cardLabels }}
                        pageSize={pageSize}
                        shown={records.length}
                        total={total}
                        locale={locale}
                        labels={{
                          showing: tBooks.raw("phoneShowing") as string,
                          more: tBooks.raw("showMore") as string,
                          loading: tBooks("loadingMore"),
                          error: tBooks("loadMoreError"),
                        }}
                        after={
                          landing && (
                            <BorrowTile count={records.length}>
                              <LibraryAccountStrip variant="tile" />
                            </BorrowTile>
                          )
                        }
                      >
                        {records.map((record, i) => (
                          // The first page's cards rise in on load (listing-motion.css).
                          <li key={record.slug} className={page === 1 ? "eb-rise" : undefined} style={{ ["--eb-i" as string]: Math.min(i, 12) }}>
                            {/* No cover preloads: the hero photo is the LCP element on
                                every width, and five eager covers would compete with it. */}
                            <PhysicalCard record={record} locale={locale} labels={cardLabels} />
                          </li>
                        ))}
                      </ResultsGrid>
                    </div>
                    {/* One pagination for every width. On a phone it is hidden and
                        "Show 18 more" appends in place (ResultsGrid) — the
                        numbered links stay in the document. */}
                    <div className="max-md:hidden">
                      <Pagination
                        variant="bar"
                        goTo
                        currentPage={page}
                        totalPages={totalPages}
                        totalItems={total}
                        pageSize={pageSize}
                        searchParams={params as Record<string, string | undefined>}
                        basePath={basePath}
                        pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
                        formatNumber={num}
                      />
                    </div>
                  </>
                )}

                {/* Below lg — where the hero has no right column — the visit card
                    comes after the results, with the help band's two actions
                    (the band is hidden there). */}
                <VisitCard
                  placement="phone"
                  locale={km ? "km" : "en"}
                  visit={visit}
                  labels={visitLabels}
                  account={landing && <LibraryAccountStrip />}
                  className="mt-8 lg:hidden"
                >
                  <div className="mt-4 grid grid-cols-2 gap-2.5">
                    <Link
                      href="/contact"
                      className={`focus-field inline-flex min-h-11 items-center justify-center rounded-[10px] border border-white/35 px-3 text-center text-[14px] font-semibold text-white [--focus-color:var(--color-white)] ${km ? "font-kh leading-[1.6]" : ""}`}
                    >
                      {tBooks("askLibrarian")}
                    </Link>
                    <RequestBookButton className={`${GHOST_ON_NAVY} !min-h-11 !w-full !px-3 !text-[14px]`} />
                  </div>
                </VisitCard>
              </section>
            </div>
          </>
        )}
      </div>

      {!catalogEmpty && (
        <HelpBand
          km={km}
          className="cat-help max-lg:hidden"
          container={CATALOG_CONTAINER}
          photo={<Image src="/images/catalogs/catalog-shelves.jpg" alt="" fill sizes="100vw" quality={70} className="object-cover" />}
          labels={{
            eyebrow: tBooks("helpEyebrow"),
            title: tBooks("helpTitle"),
            text: tBooks("helpText"),
            ask: tBooks("askLibrarian"),
          }}
        />
      )}
    </div>
    </ClientNavWrapper>
  );
}

/**
 * The catalogue holds no records yet (and nothing was filtered out): the
 * collection is still being catalogued. Turn the dead end into a useful
 * "visit the library" page.
 */
function EmptyCatalog({
  t,
  locale,
  cfg,
}: {
  t: Awaited<ReturnType<typeof getTranslations<"catalogs">>>;
  locale: string;
  cfg: Awaited<ReturnType<typeof getSiteConfig>>;
}) {
  return (
    <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-divider bg-bg-surface p-10 text-center">
      <BookOpen aria-hidden className="mb-4 size-12 text-text-muted/40" strokeWidth={1.5} />
      <h2 className="font-record text-[22px] font-bold text-text-heading">{t("emptyPreparingTitle")}</h2>
      <p className="mt-2 max-w-md text-[15px] text-text-muted">{t("emptyPreparingBody")}</p>

      <div className="mt-6 grid w-full max-w-lg gap-3 text-left sm:grid-cols-2">
        <div className="rounded-xl border border-divider bg-paper p-4">
          <h3 className="text-[12px] font-bold text-text-muted">{t("emptyHoursLabel")}</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-text-body" lang={locale}>
            {locale === "km" ? cfg.hours.km : cfg.hours.en}
          </p>
        </div>
        <div className="rounded-xl border border-divider bg-paper p-4">
          <h3 className="text-[12px] font-bold text-text-muted">{t("emptyVisitLabel")}</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-text-body" lang={locale}>
            {locale === "km" ? cfg.address.km : cfg.address.en}
          </p>
          <a
            href={cfg.links.mapPlace}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-block text-sm font-semibold text-brand underline decoration-dotted underline-offset-2 transition-colors hover:text-brand-hover"
          >
            {t("emptyVisitCta")}
          </a>
        </div>
      </div>
      <p className="mt-3 max-w-lg text-sm text-text-muted">{t("emptyBorrowNote")}</p>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <Link href="/books" className="inline-flex min-h-11 items-center rounded-[10px] bg-brand px-6 text-sm font-semibold text-brand-contrast transition hover:bg-brand-hover">
          {t("emptyPreparingCtaBooks")}
        </Link>
        <Link href="/contact" className="inline-flex min-h-11 items-center rounded-[10px] border border-divider px-6 text-sm font-semibold text-text-heading transition hover:bg-paper">
          {t("emptyPreparingCtaContact")}
        </Link>
      </div>
    </div>
  );
}
