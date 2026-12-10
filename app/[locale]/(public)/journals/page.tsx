import { Link } from "@/i18n/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getPublications } from "@/app/actions/publications";
import { isSubscribed } from "@/app/actions/subscriptions";
import SubscribeButton from "@/components/ui/books/SubscribeButton";
import type { Publication } from "@/lib/publications";
import { academicTextToPlainText } from "@/lib/publications/citations";
import { citationYear, authorList } from "@/lib/citations";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { publicationsCollectionJsonLd } from "@/lib/seo/publication-seo";
import PublicationCard from "@/components/ui/publications/PublicationCard";
import PublicationListItem from "@/components/ui/publications/PublicationListItem";
import ResultToolbar from "@/components/ui/listing/ResultToolbar";
import AppliedFilters, { type AppliedFilter } from "@/components/ui/listing/AppliedFilters";
import PublicationFilters from "@/components/ui/publications/PublicationFilters";
import PublicationsHero from "@/components/ui/publications/PublicationsHero";
import Icon from "@/components/ui/core/Icon";
import Pagination from "@/components/ui/core/Pagination";
import { ClientNavWrapper } from "@/components/ui/books/ClientNavWrapper";
import { PAGE_SIZE_OPTIONS, resolvePageSize } from "@/lib/pagination";
import { getTranslations } from "next-intl/server";
import {
  buildListingMetadata,
  isPageOutOfRange,
  parsePageParam,
} from "@/lib/seo/listing-metadata";
import { getOrgIdentity } from "@/lib/system-settings/config";
import { getCollectionStats } from "@/lib/collection-stats";
import { chooseCountLabel } from "@/lib/listing-count";
import { getPtecAuthoredPublicationIds, getPublicJournals, type JournalSummary } from "@/lib/journals/data";
import { journalTitle } from "@/lib/journals/types";
import { articlePath, JOURNALS_PATH, PTEC_PUBLICATIONS_URL } from "@/lib/journals/urls";
import { ExternalLink } from "lucide-react";
import JournalShelf from "@/components/ui/journals/JournalShelf";
import HubIntro from "@/components/seo/HubIntro";
import SparseCollectionNotice from "@/components/seo/SparseCollectionNotice";

export const dynamic = "force-dynamic";

type SP = {
  q?: string;
  keyword?: string;
  subject?: string;
  type?: string;
  journal?: string;
  year?: string;
  language?: string;
  /** "1" — only articles with a PTEC-staff author (the "By PTEC authors" row's "See all"). */
  ptec?: string;
  page?: string;
  size?: string;
  sort?: string;
  view?: string;
};

export async function generateMetadata({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<SP>;
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  // Everything that does not need `locale` starts at once; only the
  // translations wait on it. getCollectionStats() reads one row from
  // public_resource_statistics, cached under the `collection-stats` tag and
  // already read by the page body, so adding it costs no extra query and — in
  // this shape — no extra latency either.
  const [params, { locale }, stats, org] = await Promise.all([
    searchParams,
    routeParams,
    getCollectionStats(),
    getOrgIdentity(),
  ]);
  const tSeo = await getTranslations({ locale, namespace: "publications" });
  const page = parsePageParam(params.page);
  return buildListingMetadata({
    org,
    // An empty collection renders only "No publications are currently
    // available" — a soft-404, and it was indexable and in the sitemap while
    // the table held zero rows. A NULL stats read means "unknown", not
    // "empty": only a hard 0 withholds the index entry.
    isEmpty: stats?.publications === 0,
    path: JOURNALS_PATH,
    locale,
    title: tSeo("seoTitle"),
    description: tSeo("seoDescriptionEvergreen"),
    pageLabel: tSeo("pageLabel"),
    page,
    // The body clamps ?page=N to the last page, so every N past the end
    // served page 1's articles under its own indexable, self-canonical URL.
    // `stats` is already awaited above for isEmpty — this costs no extra read.
    outOfRange: isPageOutOfRange(page, stats?.publications, resolvePageSize(undefined)),
    hasFilters: !!(
      params.q ||
      params.keyword ||
      params.subject ||
      params.type ||
      params.journal ||
      params.year ||
      params.language ||
      params.ptec ||
      params.size ||
      params.sort ||
      params.view
    ),
  });
}

function matchesQ(pub: Publication, q: string): boolean {
  const needle = q.toLowerCase();
  const abstract = academicTextToPlainText(pub.abstract, pub.references);
  return [pub.title, pub.title_km, abstract, pub.author_names, pub.journal_name]
    .some((field) => field?.toLowerCase().includes(needle));
}

// Sort orders offered by the toolbar. The listing previously had none at all:
// results arrived in whatever order getPublications() returned, so a reader
// could not put the newest article first — the single most common thing anyone
// asks of a research repository.
const SORTERS: Record<string, (a: Publication, b: Publication) => number> = {
  newest: (a, b) => pubTime(b) - pubTime(a),
  oldest: (a, b) => pubTime(a) - pubTime(b),
  title: (a, b) => a.title.localeCompare(b.title),
  views: (a, b) => (b.view_count || 0) - (a.view_count || 0),
  downloads: (a, b) => (b.download_count || 0) - (a.download_count || 0),
};

/** The article's own date, falling back to its repository publish date. */
function pubTime(p: Publication): number {
  const raw = p.publication_date ?? p.published_at;
  const t = raw ? new Date(raw).getTime() : NaN;
  return Number.isNaN(t) ? 0 : t;
}

// Streamed after the shell — the only place this route reads user state.
// Hidden for anonymous visitors (mirrors HeroSubscribeBadge on books).
async function SubscribeBadge() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const subscribed = await isSubscribed("publications", "all");
  return (
    <SubscribeButton
      filterType="publications"
      filterValue="all"
      displayLabel="Journal articles"
      initialSubscribed={subscribed}
      tooltipSubscribed="ឈប់ទទួលការជូនដំណឹងអំពីអត្ថបទសិក្សាថ្មីៗ"
      tooltipUnsubscribed="ទទួលបានការជូនដំណឹងពេលមានអត្ថបទសិក្សាថ្មីៗ"
    />
  );
}

export default async function PublicationsPage({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<SP>;
  params: Promise<{ locale: string }>;
}) {
  // AccessBadge's rights vocabulary lives in the detail namespace — the
  // listing must not invent a second wording for the same claim. Both
  // translators and both params are independent of each other, so all four
  // resolve together instead of stacking round-trips.
  const [t, tDetail, tJ, params, { locale }] = await Promise.all([
    getTranslations("publications"),
    getTranslations("publicationDetail"),
    getTranslations("journals"),
    searchParams,
    routeParams,
  ]);
  const basePath = locale === "km" ? `/km${JOURNALS_PATH}` : JOURNALS_PATH;

  // Fetch every published article once, then facet/filter in-page —
  // same approach as the theses listing (dataset is institutional-scale).
  //
  // Journals are read beside the articles, not per article. A failed journal
  // read is NOT "there are no journals": the listing still lists every
  // article, it only loses the journal shelf and the canonical facet labels.
  const [{ data }, stats, journalList, ptecIdList] = await Promise.all([
    getPublications({}),
    getCollectionStats(),
    getPublicJournals().catch((e): JournalSummary[] | null => {
      console.warn("[journals] listing: journals unavailable:", e instanceof Error ? e.message : e);
      return null;
    }),
    // Supplementary: a failed read hides the row and the filter, never the listing.
    getPtecAuthoredPublicationIds().catch((e): string[] | null => {
      console.warn("[journals] listing: PTEC-authored articles unavailable:", e instanceof Error ? e.message : e);
      return null;
    }),
  ]);
  const ptecIds = new Set(ptecIdList ?? []);
  const all = data ?? [];
  const journalById = new Map((journalList ?? []).map((j) => [j.id, j]));
  // `?journal=` takes a journal SLUG (the facet writes one) or, for links
  // minted before 0148, the journal NAME the old listing filtered on.
  const journalFilter = params.journal
    ? (journalList ?? []).find((j) => j.slug === params.journal) ?? null
    : null;

  const publications = all.filter((pub) => {
    if (params.q && !matchesQ(pub, params.q)) return false;
    if (params.keyword && !pub.keywords.some((k) => k.toLowerCase() === params.keyword!.toLowerCase())) return false;
    if (params.subject && !pub.subjects.some((sub) => sub.toLowerCase() === params.subject!.toLowerCase())) return false;
    if (params.type && pub.article_type !== params.type) return false;
    if (params.journal) {
      if (journalFilter ? pub.journal_id !== journalFilter.id : pub.journal_name !== params.journal) return false;
    }
    if (params.year && citationYear(pub) !== params.year) return false;
    if (params.language && pub.language !== params.language) return false;
    if (params.ptec === "1" && !ptecIds.has(pub.id)) return false;
    return true;
  });

  // Facet options derived from the full published set: a canonical journal is
  // offered by slug under its canonical title; an article not mapped to a
  // public journal is still findable under the name it carries.
  const journalOptions = new Map<string, string>();
  for (const p of all) {
    const j = p.journal_id ? journalById.get(p.journal_id) : undefined;
    if (j) journalOptions.set(j.slug, journalTitle(j, locale));
    else if (p.journal_name) journalOptions.set(p.journal_name, p.journal_name);
  }
  const journals = [...journalOptions.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const years = [...new Set(all.map((p) => citationYear(p)).filter(Boolean))].sort().reverse() as string[];

  // Hero: repository stats + most-used keywords across the published set
  const totalDownloads = all.reduce((sum, p) => sum + (p.download_count || 0), 0);
  const keywordCounts = new Map<string, number>();
  for (const p of all) {
    for (const kw of p.keywords ?? []) {
      const key = kw.trim();
      if (key) keywordCounts.set(key, (keywordCounts.get(key) ?? 0) + 1);
    }
  }
  const popularKeywords = [...keywordCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([kw]) => kw);

  const sort = params.sort && SORTERS[params.sort] ? params.sort : "newest";
  const sorted = [...publications].sort(SORTERS[sort]);
  // List is the default and grid is opt-in: this is a research repository, and
  // a row carrying authors, source and an abstract line triages a result far
  // better than a poster whose cover is a shared journal-issue image.
  const isGrid = params.view === "grid";

  const total = sorted.length;
  const pageSize = resolvePageSize(params.size);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Number(params.page) || 1), totalPages);
  const paged = sorted.slice((page - 1) * pageSize, page * pageSize);

  const hasFilters = !!(
    params.q || params.keyword || params.subject || params.type || params.journal || params.year || params.language || params.ptec
  );

  // "By PTEC authors": the college's own research, newest first. The row
  // shows a few; "See all" applies the ptec filter to the listing below.
  const PTEC_ROW = 4;
  const ptecArticles = [...all].filter((p) => ptecIds.has(p.id)).sort(SORTERS.newest);
  // Facets offer only what the collection holds (a facet with one value
  // narrows nothing).
  const typesPresent = [...new Set(all.map((p) => p.article_type))];
  const languagesPresent = [...new Set(all.map((p) => p.language).filter(Boolean))];

  const typeLabels: Record<string, string> = {
    article: t("typeArticle"),
    review: t("typeReview"),
    account: t("typeAccount"),
    editorial: t("typeEditorial"),
  };

  // Every active narrowing, named, above the results — replacing the lone
  // "Filtered by keyword: <value> ✕" line, which covered one of six facets and
  // put a raw ✕ glyph inside a link as its only remove affordance.
  const appliedFilters: AppliedFilter[] = [
    params.q ? { key: "q", label: t("searchLabel"), value: params.q } : null,
    params.type ? { key: "type", label: t("typeLabel"), value: typeLabels[params.type] ?? params.type } : null,
    params.journal
      ? {
          key: "journal",
          label: t("journalLabel"),
          // A library translation of the title is not the journal's name (decision 2026-10-02).
          value: journalFilter ? journalTitle(journalFilter, locale) : params.journal,
        }
      : null,
    params.year ? { key: "year", label: t("yearLabel"), value: params.year } : null,
    params.language
      ? { key: "language", label: t("languageLabel"), value: params.language === "km" ? "ខ្មែរ" : "English" }
      : null,
    params.keyword ? { key: "keyword", label: t("keywordLabel"), value: params.keyword } : null,
    params.subject ? { key: "subject", label: t("subjectLabel"), value: params.subject } : null,
    params.ptec === "1" ? { key: "ptec", label: t("ptecFilterLabel"), value: t("ptecFilterValue") } : null,
  ].filter((f): f is AppliedFilter => f !== null);

  // `total` is the filtered count. The denominator is the canonical published
  // total from lib/collection-stats.ts — the same figure the homepage shows
  // for "Publications" — so "3 of 41" reconciles across surfaces. `all.length`
  // is the full fetched set and agrees with it by construction, but the
  // canonical service is what the page states.
  const countChoice = chooseCountLabel(total, stats?.publications ?? null, hasFilters);
  const countLabel =
    countChoice.kind === "none"
      ? t("noResults")
      : countChoice.kind === "filtered"
        ? t("resultCountFiltered", { count: countChoice.count, total: countChoice.total })
        : t("resultCount", { count: countChoice.count });

  // Locale-aware CollectionPage + ItemList for the clean (indexable) listing.
  const isCleanListing = !hasFilters && !params.size && !params.sort && !params.view;
  const collectionSchema = isCleanListing
    ? publicationsCollectionJsonLd({
        org: await getOrgIdentity(),
        locale,
        page,
        pageSize,
        total,
        name: t("collectionName"),
        description: t("collectionDescription"),
        publications: paged.map((p) => ({
          slug: p.slug,
          title: p.title,
          authors: authorList(p),
          journalName: p.journal_name,
          year: citationYear(p),
          doi: p.doi,
        })),
      })
    : null;

  return (
    <ClientNavWrapper>
      <PageJsonLd nodes={[collectionSchema ? collectionSchema : null]} />
      <div className="min-h-screen bg-bg-body">
        <div className="page-container py-6 md:py-8">
          {/* ── Hero: search-first header (Scholar-style) ── */}
          <PublicationsHero
            stats={{
              // Canonical published total (lib/collection-stats.ts), not the
              // length of the fetched array — the hero states a collection
              // size, so it must be the same number the homepage states.
              publications: stats?.publications ?? all.length,
              journals: journals.length,
              years: years.length,
              downloads: totalDownloads,
            }}
            popularKeywords={popularKeywords}
            currentQuery={params.q ?? ""}
            preservedParams={{
              keyword: params.keyword,
              type: params.type,
              journal: params.journal,
              year: params.year,
              language: params.language,
            }}
            labels={{
              eyebrow: t("heroEyebrow"),
              title: t("title"),
              subtitle: t("subtitle"),
              searchPlaceholder: t("searchPlaceholder"),
              searchButton: t("heroSearchButton"),
              popular: t("heroPopular"),
              statPublications: t("statPublications"),
              statJournals: t("statJournals"),
              statYears: t("statYears"),
              statDownloads: t("statDownloads"),
            }}
            badge={
              <Suspense fallback={null}>
                <SubscribeBadge />
              </Suspense>
            }
            formAction={basePath}
            note={
              <span className="inline-flex flex-wrap items-center gap-x-1.5">
                <span>{tJ("officialPublicationsNote")}</span>
                <a
                  href={PTEC_PUBLICATIONS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-brand underline-offset-2 hover:underline"
                >
                  {tJ("officialPublicationsLink")}
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only"> {tJ("opensNewTab")}</span>
                </a>
              </span>
            }
          />
          <HubIntro hub="journals" locale={locale} show={!hasFilters && page === 1} className="mb-6" />

          {/* Every public journal, each a link to its own page. This is what
              makes /journals/<journal> reachable from the collection hub —
              a journal page no hub links to is an orphan. Hidden while a
              filter or search narrows the listing. */}
          {/* Only when it adds something: while every article in the collection
              is a PTEC article, the list below already shows exactly these. */}
          {!hasFilters && page === 1 && ptecArticles.length > 0 && all.length > ptecArticles.length && (
            <section aria-labelledby="ptec-research-heading" className="mt-5">
              <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                <div>
                  <h2 id="ptec-research-heading" className="text-[12px] font-bold uppercase tracking-[0.14em] text-text-muted">
                    {tJ("ptecResearchHeading")}
                  </h2>
                  <p className="mt-0.5 text-[13px] text-text-muted">{tJ("ptecResearchIntro")}</p>
                </div>
                {ptecArticles.length > PTEC_ROW && (
                  <Link href={`${JOURNALS_PATH}?ptec=1`} className="text-[13px] font-semibold text-brand hover:underline">
                    {tJ("ptecResearchAll", { count: ptecArticles.length })}
                  </Link>
                )}
              </div>
              {/* A horizontal row on a phone (one card tall, swipe for more);
                  two columns from sm. Stacked, three cards were ~570 px above
                  the article list. */}
              <ul className="-mx-[var(--page-gutter)] mt-3 flex snap-x snap-mandatory scroll-px-[var(--page-gutter)] gap-3 overflow-x-auto px-[var(--page-gutter)] pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0">
                {ptecArticles.slice(0, PTEC_ROW).map((p) => (
                  <li key={p.id} className="w-[82%] shrink-0 snap-start sm:w-auto">
                    <Link
                      href={articlePath(p.slug)}
                      className="group flex h-full flex-col rounded-2xl border border-divider bg-bg-surface p-4 shadow-sm transition-colors hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/50"
                    >
                      <span className="font-khmer-serif text-[15px] font-bold leading-snug text-text-heading group-hover:text-brand">
                        {locale === "km" && p.title_km ? p.title_km : p.title}
                      </span>
                      {authorList(p).length > 0 && (
                        <span className="mt-1 text-[12.5px] text-text-body">{authorList(p).join(", ")}</span>
                      )}
                      <span className="mt-auto pt-2 text-[12px] text-text-muted">
                        {[p.journal_name, citationYear(p)].filter(Boolean).join(" · ")}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}


          <div className="mt-5 space-y-4">
            <PublicationFilters
              filters={{
                q: params.q ?? "",
                type: params.type ?? "",
                journal: params.journal ?? "",
                year: params.year ?? "",
                language: params.language ?? "",
                keyword: params.keyword ?? "",
              }}
              journals={journals}
              years={years}
              types={typesPresent}
              languages={languagesPresent}
              labels={{
                searchPlaceholder: t("searchPlaceholder"),
                allTypes: t("allTypes"),
                allJournals: t("allJournals"),
                allYears: t("allYears"),
                allLanguages: t("allLanguages"),
                clear: t("clearFilters"),
                typeLabel: t("typeLabel"),
                journalLabel: t("journalLabel"),
                yearLabel: t("yearLabel"),
                languageLabel: t("languageLabel"),
                types: {
                  article: t("typeArticle"),
                  review: t("typeReview"),
                  account: t("typeAccount"),
                  editorial: t("typeEditorial"),
                },
              }}
            />

            {/* What the collection has been narrowed to, and how to widen
                it — above the results, before the count. */}
            {appliedFilters.length > 0 && (
              <AppliedFilters
                filters={appliedFilters}
                params={params as Record<string, string | undefined>}
                basePath={basePath}
                heading={t("filteredBy")}
                clearAllLabel={t("clearAll")}
              />
            )}

            {/* Count + rows-per-page + sort + view. The count used to be a
                13px grey line on its own with no controls beside it: the
                listing offered no way to sort at all, and no way to switch
                between a scan-friendly list and the cover grid. */}
            <ResultToolbar
              countLabel={countLabel}
              query={params.q}
              params={params as Record<string, string | undefined>}
              isGrid={isGrid}
              sort={sort}
              pageSize={pageSize}
              pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
              basePath={basePath}
              pageSizeId="publications-page-size"
              sortOptions={[
                { value: "newest", label: t("sortNewest") },
                { value: "oldest", label: t("sortOldest") },
                { value: "title", label: t("sortTitle") },
                { value: "views", label: t("sortViews") },
                { value: "downloads", label: t("sortDownloads") },
              ]}
              sortDefaultLabel={t("sortNewest")}
              viewLabels={{ group: t("viewMode"), list: t("viewList"), grid: t("viewGrid") }}
              total={total}
            />

            {/* Results */}
            {total === 0 ? (
              <div className="flex min-h-[280px] sm:min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-divider bg-bg-surface p-6 sm:p-10 text-center">
                <Icon name="search-off" className="mb-3 text-4xl sm:text-5xl text-text-muted" />
                <h2 className="text-lg sm:text-xl font-bold text-text-body">{t("noResults")}</h2>
                <p className="mt-2 max-w-sm text-sm leading-6 text-text-muted">
                  {hasFilters ? t("noResultsFiltered") : t("noResultsEmpty")}
                </p>
                {hasFilters && (
                  <Link
                    href={JOURNALS_PATH}
                    className="mt-5 inline-flex h-10 items-center rounded-full bg-brand px-6 text-sm font-semibold text-brand-contrast transition hover:bg-brand-hover"
                  >
                    {t("clearFilters")}
                  </Link>
                )}
              </div>
            ) : (
              <>
                {/* Card/row titles are h3s; this keeps the outline h1 → h2 → h3. */}
                <h2 className="sr-only">{t("resultsHeading")}</h2>
                {isGrid ? (
                  // Column count is capped by how many results there actually
                  // are. A five-column track holding one card left it stranded
                  // at the left edge of twelve hundred empty pixels — the
                  // repository is young, and the grid has to look deliberate
                  // at three items as well as at fifty.
                  <div
                    className={`grid gap-4 sm:gap-5 ${
                      total === 1
                        ? "grid-cols-1 sm:max-w-[280px]"
                        : total === 2
                          ? "grid-cols-2 sm:max-w-[580px]"
                          : total === 3
                            ? "grid-cols-2 sm:grid-cols-3 sm:max-w-[880px]"
                            : total < 8
                              ? "grid-cols-2 sm:grid-cols-3 md:grid-cols-4"
                              : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5"
                    }`}
                  >
                    {paged.map((pub) => (
                      <PublicationCard key={pub.id} publication={pub} />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    {paged.map((pub) => (
                      <PublicationListItem
                        key={pub.id}
                        publication={pub}
                        labels={{
                          openAccess: tDetail("openAccess"),
                          licensed: tDetail("accessLicensed"),
                          rightsUnstated: tDetail("accessRightsUnstated"),
                        }}
                      />
                    ))}
                  </div>
                )}
                {!hasFilters && !params.q && total < 5 && (
                  <p className="mt-6 rounded-xl border border-dashed border-divider bg-bg-surface px-4 py-3 text-center text-[13px] text-text-muted">
                    {t("growingNote")}
                  </p>
                )}
              </>
            )}

            {total > 0 && (
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                totalItems={total}
                pageSize={pageSize}
                searchParams={params as Record<string, string | undefined>}
                basePath={basePath}
                /* No pageSizeOptions here: <ResultToolbar> above already owns
                   "Rows per page". Passing it to both rendered the same
                   control twice on one screen — once where you set the view
                   up, once at the foot of it. The footer keeps page
                   navigation only, matching the theses listing. */
              />
            )}
            {/* Every public journal, each a link to its own page — what keeps
                /journals/<journal> from being an orphan. After the results
                (articles redesign): the articles are what a reader came for,
                and the shelf above them put the first one below the fold. */}
            {!hasFilters && journalList && journalList.length > 0 && (
              <JournalShelf journals={journalList} locale={locale} />
            )}

            {/* SEO Phase 3.8: a young collection says what the library is for,
                how to add to it and where the rest is — unfiltered list only. */}
            <SparseCollectionNotice
              hub="journals"
              total={stats?.publications ?? null}
              locale={locale}
              show={!hasFilters && page === 1}
              title={tJ("contributeTitle")}
              body={tJ("contributeBody")}
            />
          </div>
        </div>
      </div>
    </ClientNavWrapper>
  );
}
