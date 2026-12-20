import type { Metadata } from "next";
import { preload } from "react-dom";
import { getTranslations } from "next-intl/server";
import BookCard from "@/components/ui/books/BookCard";
import { toBookCardList } from "@/lib/books/card-data";
import Pagination from "@/components/ui/core/Pagination";
import Icon from "@/components/ui/core/Icon";
import {
  getBooksPage,
  getFeaturedBooks,
  getDepartmentsCached,
  getLanguagesCached,
  getBookFacetRowsSafe,
  type BooksListParams,
} from "@/lib/books-data";
import { BOOKS_PAGE_SIZE_OPTIONS, resolveBooksPageSize } from "@/lib/pagination";
import { ClientNavWrapper, FilterLink } from "@/components/ui/books/ClientNavWrapper";
import { buttonClasses } from "@/components/ui/core/Button";
import FeaturedShelf from "@/components/ui/books/FeaturedShelf";
import MobileFilterSheet from "@/components/ui/books/MobileFilterSheet";
import EbooksHero from "@/components/ui/books/listing/EbooksHero";
import FilterPanel from "@/components/ui/books/listing/FilterPanel";
import ResultsToolbar, { type SortOption } from "@/components/ui/books/listing/ResultsToolbar";
import ResultsGrid from "@/components/ui/books/listing/ResultsGrid";
import HelpBand from "@/components/ui/books/listing/HelpBand";
import FilterSections, { type FilterLabels, type FilterModel } from "@/components/ui/books/listing/FilterSections";
import ViewToggle from "@/components/ui/books/listing/ViewToggle";
import { buildListingMetadata, parsePageParam } from "@/lib/seo/listing-metadata";
import { booksCollectionJsonLd, FALLBACK_OG_IMAGE } from "@/lib/seo/book-seo";
import PageJsonLd from "@/components/seo/PageJsonLd";
import HubIntro from "@/components/seo/HubIntro";
import { getOrgIdentity } from "@/lib/system-settings/config";
import { getCollectionStats } from "@/lib/collection-stats";
import { chooseCountLabel } from "@/lib/listing-count";
import {
  ADDED_BUCKETS,
  activeFilterCount,
  SORT_KEYS,
  computeFacets,
  hasNarrowing,
  listingHref,
  listingNumber,
  offeredAddedBuckets,
  offeredRatingBuckets,
  parseListingParams,
  type ListingQuery,
  type RawListingParams,
} from "@/lib/books/listing";
import { HERO_PHOTO_PRELOADS } from "@/lib/books/hero-photo";
import { plusJakarta } from "@/app/fonts";
import "@/components/ui/books/listing/listing-motion.css";

// The route renders per-request (it reads searchParams), but every Supabase
// read is served from unstable_cache in lib/books-data.ts (tag: "books"),
// invalidated by admin mutations via revalidateTag.

type SearchParams = RawListingParams;

/** The listing's parameters as the data layer takes them. Fixed key order → stable cache key. */
function toListParams(q: ListingQuery): BooksListParams {
  return {
    q: q.q,
    dept: q.dept.length ? q.dept.join(",") : undefined,
    format: q.format,
    language: q.language,
    sort: q.sort,
    added: q.added,
    rating: q.rating,
  };
}

export async function generateMetadata({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<SearchParams>;
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const query = parseListingParams(await searchParams);
  const { locale } = await routeParams;
  const t = await getTranslations({ locale, namespace: "books" });
  const page = parsePageParam(query.page);
  const hasFilters = hasNarrowing(query) || !!(query.sort || query.size);

  // Clean (indexable) listing pages get the live collection count in the
  // description and noindex past the last page. Served from the same
  // unstable_cache entry the page render uses, so this adds no extra query.
  let total = 0;
  let onPageCount = -1;
  if (!hasFilters) {
    const res = await getBooksPage({}, page, resolveBooksPageSize(undefined));
    total = res.total;
    onPageCount = res.books.length;
  }

  return buildListingMetadata({
    org: await getOrgIdentity(),
    path: "/books",
    locale,
    title: t("metaTitle"),
    description:
      total > 0
        ? t("seoDescription", { count: total })
        : t("seoDescriptionEvergreen"),
    page,
    hasFilters,
    image: FALLBACK_OG_IMAGE,
    imageAlt: t("seoTitle"),
    pageLabel: t("pageLabel"),
    outOfRange: page > 1 && onPageCount === 0,
  });
}

export default async function BooksPage({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<SearchParams>;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await routeParams;
  const otherLocale = locale === "km" ? "en" : "km";
  const km = locale === "km";
  const [t, tOther, tBook, tNav, tSearch] = await Promise.all([
    getTranslations("books"),
    getTranslations({ locale: otherLocale, namespace: "books" }),
    getTranslations("bookDetail"),
    getTranslations("nav"),
    getTranslations("search"),
  ]);
  const query = parseListingParams(await searchParams);
  const basePath = km ? "/km/books" : "/books";
  const num = (n: number) => listingNumber(n, locale);

  // The band photo is a CSS background (listing-motion.css); preload the same
  // file under the same media query so it is fetched with the document.
  for (const p of HERO_PHOTO_PRELOADS) {
    preload(p.href, { as: "image", type: "image/avif", media: p.media, fetchPriority: "low" });
  }

  const listParams = toListParams(query);
  const requestedPage = Math.max(1, Number(query.page) || 1);
  const pageSize = resolveBooksPageSize(query.size);

  const [{ books, total, nextCursor }, departmentNames, languageValues, stats, featured, facetRows] = await Promise.all([
    getBooksPage(listParams, requestedPage, pageSize),
    getDepartmentsCached(),
    getLanguagesCached(),
    getCollectionStats(),
    getFeaturedBooks(),
    getBookFacetRowsSafe(),
  ]);

  const hasFilters = hasNarrowing(query);

  // `total` is the exact DB count for the ACTIVE filters — never books.length,
  // which is only the current page. `stats.books` is the canonical published
  // e-book total (identical predicate to the listing query, so the unfiltered
  // listing and the homepage "E-books" figure are the same number by
  // construction). With filters on, both are shown: "24 of 116 e-books".
  const countChoice = chooseCountLabel(total, stats?.books ?? null, hasFilters);
  const countLabel =
    countChoice.kind === "none"
      ? t("noResults")
      : countChoice.kind === "filtered"
        ? t("resourcesFiltered", { count: num(countChoice.count), total: num(countChoice.total) })
        : t(countChoice.count === 1 ? "resources" : "resourcesPlural", { count: num(countChoice.count) });
  const collectionTotal = stats?.books ?? facetRows?.length ?? null;

  // ── Filter model ────────────────────────────────────────────────────────
  // Counts are computed over one cached read of the collection. They cannot
  // see a text query or a format filter, so while either is on, the sections
  // show their options without numbers rather than numbers that disagree
  // with the list beside them (lib/books/listing.ts).
  const facets = facetRows ? computeFacets(facetRows, query, new Date()) : null;
  const countsOn = !!facets && !query.q && !query.format;
  const count = (n: number | undefined) => (countsOn ? (n ?? 0) : null);

  const deptNames = facets ? facets.departmentsAll.map((d) => d.name) : departmentNames;
  for (const d of query.dept) if (!deptNames.includes(d)) deptNames.unshift(d);
  const languageLabel = (v: string) =>
    v === "Khmer" ? tBook("languageKhmer") : v === "English" ? tBook("languageEnglish") : v;
  // Every language in the collection (the facet rows are read past the
  // 1,000-row cap; the cached list is the fallback when they are not there).
  const collectionLanguages = facetRows
    ? [...new Set(facetRows.map((r) => r.language).filter((l): l is string => !!l))].toSorted((a, b) => a.localeCompare(b))
    : languageValues;
  const languageCounts = new Map(facets?.languages.map((l) => [l.value, l.count]));
  const langValues = [...new Set([...collectionLanguages, ...(query.language ? [query.language] : [])])];
  const addedBuckets = facets ? offeredAddedBuckets(facets, query.added) : [...ADDED_BUCKETS];
  const ratingBuckets = facets && facets.rated > 0 ? offeredRatingBuckets(facets, query.rating) : query.rating ? [query.rating] : [];

  const model: FilterModel = {
    departments: deptNames.map((name) => ({ name, count: count(facets?.departments.get(name)) })),
    languages: langValues.map((value) => ({
      value,
      label: languageLabel(value),
      count: count(languageCounts.get(value)),
    })),
    added: addedBuckets.map((bucket) => ({ bucket, label: t(`added_${bucket}`), count: count(facets?.added[bucket]) })),
    addedAnyCount: count(facets?.anyAdded),
    rating: ratingBuckets.map((bucket) => ({ bucket, count: count(facets?.rating[bucket]) })),
    ratingAnyCount: count(facets?.anyRating),
  };
  const filterLabels: FilterLabels = {
    department: t("filterDepartment"),
    deptSearch: t("deptSearchLabel"),
    deptNoMatch: t("deptNoMatch"),
    deptShowAll: t("deptShowAll", { count: num(deptNames.length) }),
    deptShowFewer: t("deptShowFewer"),
    language: t("filterLanguage"),
    languageAll: t("languageAll"),
    added: t("filterAdded"),
    addedAny: t("addedAny"),
    rating: t("filterRating"),
    ratingAny: t("ratingAny"),
    ratingUp: t("ratingUp"),
    ratingStars: { "4": t("ratingStars", { stars: num(4) }), "3": t("ratingStars", { stars: num(3) }) },
    apply: t("applyFilters"),
  };

  // ── Sort ────────────────────────────────────────────────────────────────
  // Only orders the data can answer: "Highest rated" needs at least one
  // reviewed book, and is otherwise an order by nothing.
  const activeSort = (SORT_KEYS as readonly string[]).includes(query.sort ?? "") ? query.sort! : "newest";
  const sortHref = (value: string) => listingHref(basePath, query, { sort: value === "newest" ? null : value });
  const sortOptions: SortOption[] = [
    { value: "newest", label: t("sortTabNewest") },
    { value: "views", label: t("sortViews") },
    { value: "downloads", label: t("sortDownloads") },
    ...((facets?.rated ?? 0) > 0 || activeSort === "rating" ? [{ value: "rating", label: t("sortRating") }] : []),
    { value: "title_asc", label: t("sortTabTitle") },
    { value: "oldest", label: t("sortTabOldest") },
  ].map((o) => ({ ...o, href: sortHref(o.value) }));
  // Clear all keeps the search, the sort and the page size.
  const clearHref = listingHref(basePath, query, { dept: [], language: null, format: null, added: null, rating: null });
  const filtersKey = listingHref(basePath, query, { page: query.page ?? null });
  const activeFilters = activeFilterCount(query);

  // Structured data only for the clean, indexable listing (no filter/search/
  // sort params): the schema URL must equal the page's canonical URL, and
  // filtered variants are noindex anyway.
  const isCleanListing = !(hasFilters || query.sort || query.size);
  const collectionSchema = isCleanListing
    ? booksCollectionJsonLd({
        org: await getOrgIdentity(),
        locale,
        page: requestedPage,
        pageSize,
        total,
        name: t("seoTitle"),
        description:
          total > 0
            ? t("seoDescription", { count: total })
            : t("seoDescriptionEvergreen"),
        books: books.map((b) => ({ slug: b.slug, title: b.title })),
      })
    : null;

  const totalPages = Math.ceil(total / pageSize);
  const page = Math.min(requestedPage, Math.max(1, totalPages));
  const from = total > 0 ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);
  const resultsId = "eb-results";

  // What a Books search submits besides `q`, so it keeps the reader's view.
  const hidden: Record<string, string> = {};
  for (const [k, v] of Object.entries(listingHrefParams(query))) if (v && k !== "q") hidden[k] = v;

  return (
    <ClientNavWrapper>
      <PageJsonLd nodes={[collectionSchema ? collectionSchema : null]} />
      <div className={`${plusJakarta.variable} min-h-screen bg-bg-body font-ui`}>
        <EbooksHero
          locale={locale}
          otherLocale={otherLocale}
          basePath={basePath}
          query={query}
          hidden={hidden}
          total={collectionTotal}
          departments={facets ? facets.departmentsAll : null}
          labels={{
            home: tNav("home"),
            digitalLibrary: tNav("digitalLibraryTitle"),
            title: t("navTitle"),
            otherTitle: tOther("navTitle"),
            titleLead: t("heroTitleLead"),
            titleKey: t("heroTitleKey"),
            intro: t("heroIntro"),
            countLine: t("heroCountLine", { count: num(collectionTotal ?? 0) }),
            browseByDept: t("browseByDept"),
            all: t("allOption"),
          }}
          searchLabels={{
            field: t("searchLabel"),
            placeholder: t("searchPlaceholder"),
            scope: t("searchScopeLabel"),
            submit: t("searchSubmit"),
            shortcut: t("searchShortcut"),
            suggestions: t("searchSuggestions"),
          }}
          scopeLabels={{
            book: tSearch("tabBooks"),
            all: tSearch("tabAll"),
            research: tSearch("tabTheses"),
            publication: tSearch("tabPublications"),
          }}
        />

        <div className="page-container pb-16 pt-6 md:pt-10 lg:pb-20">
          <HubIntro hub="books" locale={locale} show={!hasFilters && requestedPage === 1} className="mb-8" />

          <MobileFilterSheet
            sections={
              <FilterSections key={filtersKey} basePath={basePath} query={query} model={model} labels={filterLabels} locale={locale} idPrefix="eb-sheet" />
            }
            toolbarEnd={<ViewToggle target={resultsId} label={t("viewLabel")} gridLabel={t("viewGrid")} listLabel={t("viewList")} />}
            activeCount={activeFilters}
            clearHref={clearHref}
            countLabel={countLabel}
            showLabel={t("sheetShow", { count: total, n: num(total) })}
            sortOptions={sortOptions}
            activeSort={activeSort}
          />

          <div className="lg:grid lg:grid-cols-[268px_minmax(0,1fr)] lg:items-start lg:gap-8">
            <FilterPanel
              title={t("filtersAction")}
              asideLabel={t("filtersLabel")}
              clearAll={t("clearAll")}
              clearHref={activeFilters > 0 ? clearHref : null}
            >
              {/* Keyed by the URL: a navigation from anywhere redraws the controls from it. */}
              <FilterSections key={filtersKey} basePath={basePath} query={query} model={model} labels={filterLabels} locale={locale} idPrefix="eb-panel" />
              {/* In place of a Format filter — every book here is a PDF, so a
                  format choice would be a control that changes nothing. */}
              <p className="mt-2 flex items-center gap-2 border-t border-divider pt-4 text-[13px] text-text-muted">
                <span className="rounded-[5px] bg-gold-50 px-1.5 py-0.5 text-[11px] font-bold text-gold-800 dark:bg-accent/15 dark:text-accent-text">
                  PDF
                </span>
                {t("pdfNote")}
              </p>
            </FilterPanel>

            <section aria-labelledby="eb-results-title" className="min-w-0">
              <ResultsToolbar
                sortOptions={sortOptions}
                activeSort={activeSort}
                showing={total > 0 ? t("toolbarShowing", { from: num(from), to: num(to) }) : null}
                count={num(total)}
                noun={t("countNoun", { count: total })}
                km={km}
                sortLabel={t("sortGroupLabel")}
                viewLabels={{ label: t("viewLabel"), grid: t("viewGrid"), list: t("viewList") }}
                resultsId={resultsId}
              />
              {query.q && (
                <p className="-mt-3 mb-5 text-[15px] text-text-muted">
                  {countLabel} {t("resultsFor")} <span className="font-semibold text-text-heading">&ldquo;{query.q}&rdquo;</span>
                </p>
              )}

              {books.length === 0 ? (
                <EmptyState hasFilters={hasFilters} query={query.q} t={t} basePath={basePath} />
              ) : (
                <>
                  <ResultsGrid
                    key={listingHref(basePath, query, { page: query.page ?? null })}
                    id={resultsId}
                    labelledBy="eb-results-title"
                    source={{ kind: "books", params: listParams, cursor: nextCursor }}
                    pageSize={pageSize}
                    shown={books.length}
                    total={total}
                    locale={locale}
                    labels={{
                      showing: t.raw("phoneShowing") as string,
                      more: t.raw("showMore") as string,
                      loading: t("loadingMore"),
                      error: t("loadMoreError"),
                    }}
                  >
                    {toBookCardList(books).map((book, i) => (
                      // The first page's cards rise in on load (listing-motion.css).
                      <li key={book.slug} className={requestedPage === 1 ? "eb-rise" : undefined} style={{ ["--eb-i" as string]: i }}>
                        <BookCard book={book} variant="listing" priority={i < 5} />
                      </li>
                    ))}
                  </ResultsGrid>
                  {/* One pagination for every width. On a phone it is hidden and
                      "Show 24 more" appends in place (ResultsGrid) — the
                      numbered links stay in the document for crawlers. */}
                  <div className="max-md:hidden">
                    <Pagination
                      variant="bar"
                      currentPage={requestedPage}
                      totalPages={totalPages}
                      totalItems={total}
                      pageSize={pageSize}
                      searchParams={listingHrefParams(query)}
                      basePath={basePath}
                      pageSizeOptions={[...BOOKS_PAGE_SIZE_OPTIONS]}
                      formatNumber={num}
                      summary={t.rich("paginationSummary", {
                        from: num(from),
                        to: num(to),
                        total: num(total),
                        b: (chunks) => <strong className="font-semibold text-text-heading">{chunks}</strong>,
                      })}
                    />
                  </div>
                </>
              )}
            </section>
          </div>
        </div>

        {/* Editorial curation, after the collection and only where it does
            not talk over the reader: the clean first page, never a search
            result, a filtered view or page 2. The section returns null when
            nothing is featured, so an empty shelf costs no markup. */}
        {isCleanListing && requestedPage === 1 && <FeaturedShelf books={featured} locale={locale} />}

        <HelpBand
          km={km}
          labels={{
            eyebrow: t("helpEyebrow"),
            title: t("helpTitle"),
            text: t("helpText"),
            ask: t("askLibrarian"),
          }}
        />
      </div>
    </ClientNavWrapper>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** The listing's URL parameters as a flat record (departments comma-joined). */
function listingHrefParams(q: ListingQuery): Record<string, string | undefined> {
  const href = listingHref("", q, { page: q.page ?? null });
  const out: Record<string, string | undefined> = {};
  new URLSearchParams(href.split("?")[1] ?? "").forEach((v, k) => {
    out[k] = v;
  });
  delete out.page;
  delete out.q;
  return { q: q.q, ...out };
}

function EmptyState({
  hasFilters,
  query,
  t,
  basePath,
}: {
  hasFilters: boolean;
  query?: string;
  t: Awaited<ReturnType<typeof getTranslations<"books">>>;
  basePath: string;
}) {
  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-divider bg-bg-surface p-6 text-center sm:min-h-[360px] sm:p-10">
      <Icon name="search-off" className="mb-3 text-4xl text-text-muted sm:text-5xl" />
      <h3 className="text-lg font-bold text-text-body sm:text-xl">{t("emptyTitle")}</h3>
      <p className="mt-2 max-w-sm text-sm leading-6 text-text-muted">
        {query
          ? t("emptyHintQuery", { query })
          : hasFilters
            ? t("emptyHintFilters")
            : t("emptyHintEmpty")}
      </p>
      {hasFilters && (
        <FilterLink href={basePath} className={buttonClasses("primary", "md", "mt-5")}>
          {t("clearFilters")}
        </FilterLink>
      )}
    </div>
  );
}
