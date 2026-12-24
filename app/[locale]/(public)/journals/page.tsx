import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getPublications } from "@/app/actions/publications";
import { isSubscribed } from "@/app/actions/subscriptions";
import PageJsonLd from "@/components/seo/PageJsonLd";
import HubIntro from "@/components/seo/HubIntro";
import { ClientNavWrapper } from "@/components/ui/books/ClientNavWrapper";
import SubscribeButton from "@/components/ui/books/SubscribeButton";
import Pagination from "@/components/ui/core/Pagination";
import JournalIndex from "@/components/ui/journals/JournalIndex";
import { JOURNAL_LINK } from "@/components/ui/journals/JournalLayout";
import JournalsHero from "@/components/ui/journals/JournalsHero";
import AppliedFilters, { type AppliedFilter } from "@/components/ui/listing/AppliedFilters";
import FilteredListing, { type FilterGroup } from "@/components/ui/listing/FilteredListing";
import PublicationListItem from "@/components/ui/publications/PublicationListItem";
import { Link } from "@/i18n/navigation";
import { authorList, citationYear } from "@/lib/citations";
import { getCollectionStats } from "@/lib/collection-stats";
import { langFor } from "@/lib/i18n/script";
import { getPtecAuthoredPublicationIds, getPublicJournals, type JournalSummary } from "@/lib/journals/data";
import {
  clearFilters,
  FACETS,
  filterListing,
  firstParam,
  isNarrowed,
  listingHref,
  listingParams,
  OFFERED_SORTS,
  PARAM_ORDER,
  parseListingQuery,
  resolveJournalNames,
  resolveSort,
  SORTERS,
  toListingRow,
  type FacetKey,
  type RawParams,
} from "@/lib/journals/listing";
import { journalTitle } from "@/lib/journals/types";
import { JOURNALS_PATH } from "@/lib/journals/urls";
import { chooseCountLabel } from "@/lib/listing-count";
import { resolvePageSize } from "@/lib/pagination";
import { buildListingMetadata, isPageOutOfRange, parsePageParam } from "@/lib/seo/listing-metadata";
import { publicationsCollectionJsonLd } from "@/lib/seo/publication-seo";
import { createClient } from "@/lib/supabase/server";
import { getOrgIdentity } from "@/lib/system-settings/config";

export const dynamic = "force-dynamic";

/** Every parameter that makes the address something other than the plain list. */
const VARIANT_PARAMS = [
  "q", "keyword", "subject", "type", "journal", "year", "language", "ptec", "access", "size", "sort", "view",
] as const;
const isVariant = (params: RawParams) => VARIANT_PARAMS.some((key) => !!firstParam(params[key]));

export async function generateMetadata({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<RawParams>;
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
  const page = parsePageParam(firstParam(params.page));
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
    hasFilters: isVariant(params),
  });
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
      className="focus-field inline-flex min-h-11 items-center gap-1.5 rounded-sm text-[14px] font-medium"
      tooltipSubscribed="ឈប់ទទួលការជូនដំណឹងអំពីអត្ថបទសិក្សាថ្មីៗ"
      tooltipUnsubscribed="ទទួលបានការជូនដំណឹងពេលមានអត្ថបទសិក្សាថ្មីៗ"
    />
  );
}

export default async function JournalsPage({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<RawParams>;
  params: Promise<{ locale: string }>;
}) {
  const [t, tJ, tHub, params, { locale }] = await Promise.all([
    getTranslations("publications"),
    getTranslations("journals"),
    getTranslations("journals.hub"),
    searchParams,
    routeParams,
  ]);
  const basePath = locale === "km" ? `/km${JOURNALS_PATH}` : JOURNALS_PATH;
  const showJournals = firstParam(params.view) === "journals";

  // Every published article once, then filtered in the page: right for
  // hundreds of articles, not for thousands (docs/journals-redesign/PLAN.md).
  //
  // A failed journal read is NOT "there are no journals": the list still
  // holds every article and only loses the journals' own names.
  const [{ data }, stats, journalList, ptecIdList] = await Promise.all([
    getPublications({}),
    getCollectionStats(),
    getPublicJournals().catch((e): JournalSummary[] | null => {
      console.warn("[journals] listing: journals unavailable:", e instanceof Error ? e.message : e);
      return null;
    }),
    getPtecAuthoredPublicationIds().catch((e): string[] | null => {
      console.warn("[journals] listing: PTEC-authored articles unavailable:", e instanceof Error ? e.message : e);
      return null;
    }),
  ]);
  const all = data ?? [];
  const ptecIds = new Set(ptecIdList ?? []);
  const journals = journalList?.filter((j) => j.articleCount > 0) ?? null;
  const journalBySlug = new Map((journalList ?? []).map((j) => [j.slug, j]));

  const slugById = new Map((journalList ?? []).map((j) => [j.id, j.slug]));
  const rows = all.map((p) => toListingRow(p, slugById, ptecIds));
  const asked = resolveJournalNames(parseListingQuery(params), rows);
  // Not knowing who the PTEC authors are is not "there are none".
  const query = ptecIdList ? asked : { ...asked, ptec: false };
  const { matched, facets } = filterListing(rows, query);

  const sort = resolveSort(query.sort);
  const sorted = matched.map((r) => r.pub).sort(SORTERS[sort]);
  const total = sorted.length;
  const pageSize = resolvePageSize(query.size);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(parsePageParam(firstParam(params.page)), totalPages);
  const paged = sorted.slice((page - 1) * pageSize, page * pageSize);
  const narrowed = isNarrowed(query);

  const typeLabels: Record<string, string> = {
    article: t("typeArticle"),
    review: t("typeReview"),
    account: t("typeAccount"),
    editorial: t("typeEditorial"),
  };
  const valueLabel: Record<FacetKey, (value: string) => string> = {
    access: (v) => tJ(`articleAccess.${v as "open" | "readHere" | "publisher" | "recordOnly"}`),
    // A library translation of a title is not the journal's name (decision 2026-10-02).
    journal: (v) => {
      const journal = journalBySlug.get(v);
      return journal ? journalTitle(journal, locale) : v;
    },
    year: (v) => v,
    type: (v) => typeLabels[v] ?? v,
  };
  const facetHeading: Record<FacetKey, string> = {
    access: tJ("accessLabel"),
    journal: t("journalLabel"),
    year: t("yearLabel"),
    type: t("typeLabel"),
  };

  // One article leaves nothing to filter.
  const groups: (FilterGroup & { key: FacetKey | "ptec" })[] =
    all.length < 2
      ? []
      : [
          {
            key: "ptec" as const,
            heading: tHub("ptecHeading"),
            options: facets.ptec.map((o) => ({ ...o, label: tHub("ptecOption") })),
          },
          ...FACETS.map((key) => ({
            key,
            heading: facetHeading[key],
            options: facets[key].map((o) => {
              const label = valueLabel[key](o.value);
              return { ...o, label, lang: key === "journal" ? (langFor(label, locale) ?? undefined) : undefined };
            }),
          })),
        ]
          .filter((g) => g.options.length > 0)
          .map((g) => ({ ...g, showAll: tHub("showMore", { count: g.options.length }) }));
  const appliedCount = groups.reduce((n, g) => n + (g.key === "ptec" ? Number(query.ptec) : query[g.key].length), 0);

  // Everything the list has been narrowed to, each with its way back: a
  // keyword, a subject or a language has no control of its own on the page.
  const without = (patch: Partial<typeof query>) => listingHref(basePath, { ...query, ...patch });
  const narrowings: (AppliedFilter | false | "")[] = [
    query.q && { key: "q", label: t("searchLabel"), value: query.q, href: without({ q: "" }) },
    query.keyword && { key: "keyword", label: t("keywordLabel"), value: query.keyword, href: without({ keyword: "" }) },
    query.subject && { key: "subject", label: t("subjectLabel"), value: query.subject, href: without({ subject: "" }) },
    query.language && {
      key: "language",
      label: t("languageLabel"),
      value: query.language === "km" ? "ខ្មែរ" : "English",
      href: without({ language: "" }),
    },
    query.ptec && { key: "ptec", label: t("ptecFilterLabel"), value: t("ptecFilterValue"), href: without({ ptec: false }) },
    ...FACETS.flatMap((key) =>
      query[key].map((value) => ({
        key,
        label: facetHeading[key],
        value: valueLabel[key](value),
        href: without({ [key]: query[key].filter((v) => v !== value) }),
      })),
    ),
  ];
  const applied = narrowings.filter((f) => !!f);

  // The denominator is the canonical published total, so "3 of 41" agrees
  // with the figure every other page states.
  const countChoice = chooseCountLabel(total, stats?.publications ?? null, narrowed);
  const countLabel =
    countChoice.kind === "none"
      ? t("noResults")
      : countChoice.kind === "filtered"
        ? t("resultCountFiltered", { count: countChoice.count, total: countChoice.total })
        : t("resultCount", { count: countChoice.count });

  const sortLabels: Record<string, string> = {
    newest: tHub("sortNewest"),
    title: t("sortTitle"),
    oldest: t("sortOldest"),
    views: t("sortViews"),
    downloads: t("sortDownloads"),
  };
  // An older link's order stays named while it is in use.
  const sortValues = [...new Set<string>([...OFFERED_SORTS, sort])];

  // Locale-aware CollectionPage + ItemList for the clean (indexable) listing.
  const collectionSchema = isVariant(params)
    ? null
    : publicationsCollectionJsonLd({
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
      });

  const kept = showJournals ? [] : listingParams(query).filter(([key]) => key !== "q");
  const pageParams: RawParams = {};
  for (const [key, value] of listingParams(query)) pageParams[key] = [pageParams[key] ?? [], value].flat();

  return (
    <ClientNavWrapper dim={false}>
      <PageJsonLd nodes={[collectionSchema]} />
      <div className="journal-page min-h-screen bg-bg-body pb-20 lg:pb-[72px]">
        <JournalsHero action={basePath} query={showJournals ? "" : query.q} kept={kept} />
        <div className="page-container">
          <div className="flex flex-wrap items-center justify-between gap-x-6 border-b border-divider">
            <nav aria-label={tHub("view")} className="flex gap-7 lg:gap-8">
              <Tab href={JOURNALS_PATH} current={!showJournals} label={tHub("articlesTab")} count={stats?.publications ?? all.length} />
              <Tab href={`${JOURNALS_PATH}?view=journals`} current={showJournals} label={tHub("journalsTab")} count={journals?.length ?? null} />
            </nav>
            <Suspense fallback={null}>
              <SubscribeBadge />
            </Suspense>
          </div>

          {showJournals ? (
            <JournalIndex journals={journals} locale={locale} />
          ) : (
            <>
              <HubIntro hub="journals" locale={locale} show={!narrowed && page === 1} className="mt-6" />
              <FilteredListing
                basePath={basePath}
                params={listingParams(query)}
                order={PARAM_ORDER}
                groups={groups}
                total={total}
                countLabel={countLabel}
                appliedCount={appliedCount}
                labels={{
                  filters: tHub("filtersLabel"),
                  filterHeading: tHub("filterHeading"),
                  applied: tHub("activeFilters", { count: appliedCount }),
                  apply: tHub("apply"),
                  showFewer: tHub("showFewer"),
                  showResults: tHub("showArticles", { count: total }),
                  results: tHub("results"),
                  sortBy: tHub("sortBy"),
                  selectSearch: tHub("sortSearch"),
                  sortSearchLabel: tHub("sortSearchLabel"),
                  selectNone: tHub("sortNone"),
                }}
                sort={sort}
                sortOptions={total > 1 ? sortValues.map((value) => ({ value, label: sortLabels[value] })) : []}
              >
                {applied.length > 0 && (
                  <div className="border-b border-divider py-1.5">
                    <AppliedFilters
                      plain
                      filters={applied}
                      params={{}}
                      basePath={basePath}
                      heading={t("filteredBy")}
                      clearAllLabel={t("clearAll")}
                      clearHref={listingHref(basePath, clearFilters(query))}
                      removeLabel={(f) => tHub("removeFilter", { label: f.label, value: f.value })}
                    />
                  </div>
                )}
                {total === 0 ? (
                  <div className="py-8 text-[16px] text-text-body">
                    <p>{narrowed ? t("noResultsFiltered") : t("noResultsEmpty")}</p>
                    {narrowed && (
                      <p className="mt-2">
                        <Link href={JOURNALS_PATH} className={`${JOURNAL_LINK} inline-flex min-h-11 items-center font-semibold`}>
                          {t("clearFilters")}
                        </Link>
                      </p>
                    )}
                  </div>
                ) : (
                  <ol>
                    {paged.map((pub) => (
                      <PublicationListItem key={pub.id} publication={pub} ptecAuthor={ptecIds.has(pub.id)} />
                    ))}
                  </ol>
                )}
                {total > 0 && (
                  <Pagination
                    largeTargets
                    currentPage={page}
                    totalPages={totalPages}
                    totalItems={total}
                    pageSize={pageSize}
                    searchParams={pageParams}
                    basePath={basePath}
                  />
                )}
                <p className="mt-6 border-y border-divider py-6 text-[15px] text-text-body">
                  <strong className="font-semibold text-text-heading">{tHub("submitLead")}</strong> {tHub("submitBody")}{" "}
                  <Link href="/?action=deposit#contribute" className={`${JOURNAL_LINK} font-semibold`}>
                    {tHub("submitLink")}
                  </Link>
                </p>
              </FilteredListing>
            </>
          )}
        </div>
      </div>
    </ClientNavWrapper>
  );
}

/** One of the two views. A link, so each has its own address. */
function Tab({ href, current, label, count }: { href: string; current: boolean; label: string; count: number | null }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`focus-field inline-flex min-h-[52px] items-center gap-1.5 text-[16px] lg:min-h-[60px] ${
        current ? "font-semibold text-brand shadow-[inset_0_-2px_0_var(--ptec-brand)]" : "text-text-body hover:text-brand"
      }`}
    >
      {label}
      {count !== null && <span className="font-normal tabular-nums">{count}</span>}
    </Link>
  );
}
