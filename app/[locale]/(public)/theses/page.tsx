import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getThesisFaculties, getThesisPrograms, getTheses } from "@/app/actions/theses";
import HubIntro from "@/components/seo/HubIntro";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { ClientNavWrapper } from "@/components/ui/books/ClientNavWrapper";
import Pagination from "@/components/ui/core/Pagination";
import AppliedFilters, { type AppliedFilter } from "@/components/ui/listing/AppliedFilters";
import FilteredListing, { type FilterGroup, type FilterPicker } from "@/components/ui/listing/FilteredListing";
import ListingHero from "@/components/ui/listing/ListingHero";
import { BUTTON_SECONDARY } from "@/components/ui/record/styles";
import ListingFoot from "@/components/ui/theses/listing/ListingFoot";
import ThesisRow from "@/components/ui/theses/listing/ThesisRow";
import { cohortLabel } from "@/components/ui/theses/record/display";
import { Link } from "@/i18n/navigation";
import { getCollectionStats } from "@/lib/collection-stats";
import { chooseCountLabel } from "@/lib/listing-count";
import { resolvePageSize } from "@/lib/pagination";
import {
  buildListingMetadata,
  isPageOutOfRange,
  parsePageParam,
} from "@/lib/seo/listing-metadata";
import { thesesCollectionJsonLd } from "@/lib/seo/thesis-seo";
import { getOrgIdentity } from "@/lib/system-settings/config";
import {
  clearFilters,
  FACETS,
  filterListing,
  firstParam,
  isNarrowed,
  listingHref,
  listingParams,
  PARAM_ORDER,
  parseListingQuery,
  PICKERS,
  resolveSort,
  SORTERS,
  toListingRow,
  type FacetKey,
  type ListingRow,
  type RawParams,
  type SortKey,
} from "@/lib/theses/listing";
import { getYear } from "@/lib/theses/report-fields";

export const dynamic = "force-dynamic";

/** Anything that makes the address something other than the plain list. `view` is from before the redesign. */
const isVariant = (params: RawParams) => [...PARAM_ORDER, "view"].some((key) => !!firstParam(params[key]));

export async function generateMetadata({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<RawParams>;
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  // Everything that does not need `locale` starts at once; only the
  // translations wait on it — the shape /journals already uses. The page body
  // CLAMPS ?page=N to the last page, so without `outOfRange` every N past the
  // end serves page 1's rows under its own indexable, self-canonical URL. The
  // count comes from getCollectionStats(), cached under the "collection-stats"
  // tag and already read by this page's body, so it costs no extra query and —
  // in this shape — no extra latency either. A null read is UNKNOWN, and
  // isPageOutOfRange() treats it as in-range: a failed count must never
  // noindex a real page.
  const [params, { locale }, stats, org] = await Promise.all([
    searchParams,
    routeParams,
    getCollectionStats(),
    getOrgIdentity(),
  ]);
  const t = await getTranslations({ locale, namespace: "theses" });
  const page = parsePageParam(firstParam(params.page));
  return buildListingMetadata({
    org,
    path: "/theses",
    locale,
    title: t("seoTitle"),
    description: t("seoDescriptionEvergreen"),
    pageLabel: t("pageLabel"),
    page,
    outOfRange: isPageOutOfRange(page, stats?.theses, resolvePageSize(undefined)),
    // An empty collection is a soft-404, like /journals (SEO Phase 3.8). A
    // NULL stats read is "unknown", never empty.
    isEmpty: stats?.theses === 0,
    hasFilters: isVariant(params),
  });
}

export default async function ThesesPage({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<RawParams>;
  params: Promise<{ locale: string }>;
}) {
  const [t, tList, tFilters, tDetail, tNav, params, { locale }] = await Promise.all([
    getTranslations("theses"),
    getTranslations("theses.list"),
    getTranslations("theses.appliedFilters"),
    getTranslations("thesisDetail"),
    getTranslations("nav"),
    searchParams,
    routeParams,
  ]);
  const basePath = locale === "km" ? "/km/theses" : "/theses";

  // Every published thesis once, then filtered in the page, so each filter's
  // count uses the same test as the results. Right for hundreds of theses,
  // not for thousands.
  const [reports, programsRes, facultiesRes, stats] = await Promise.all([
    getTheses({ publishedOnly: true }),
    getThesisPrograms(),
    getThesisFaculties(),
    getCollectionStats(),
  ]);
  const query = parseListingQuery(params);
  const shell = (children: React.ReactNode) => (
    <ClientNavWrapper dim={false}>
      <div className="thesis-page min-h-screen bg-bg-body pb-20 lg:pb-[72px]">
        <ListingHero
          id="theses-title"
          photo="/home/graduation-reports.webp"
          photoClassName="object-[50%_72%]"
          labels={{
            home: tNav("home"),
            section: tNav("digitalLibraryTitle"),
            title: tList("crumb"),
            titleLead: tList("titleLead"),
            titleKey: tList("titleKey"),
            intro: tList("intro"),
            search: tList("searchLabel"),
            searchPlaceholder: tList("searchPlaceholder"),
            submit: tList("searchSubmit"),
          }}
          action={basePath}
          query={query.q}
          kept={listingParams(query).filter(([key]) => key !== "q")}
        />
        <div className="page-container">{children}</div>
      </div>
    </ClientNavWrapper>
  );

  // A failed read is not "no theses": say so, and keep the reader's search.
  if (reports.error) {
    return shell(
      <Notice title={tList("errorTitle")} body={tList("errorBody")}>
        {/* A plain link, so the browser asks again for the whole page. */}
        <a href={listingHref(basePath, query)} className={BUTTON_SECONDARY}>
          {tList("tryAgain")}
        </a>
      </Notice>,
    );
  }

  // ── Names ─────────────────────────────────────────────────────────────────
  const localName = (n: { name_en: string; name_km?: string | null }) => (locale === "km" && n.name_km) || n.name_en;
  const programNames = new Map((programsRes.data ?? []).map((p) => [p.code, localName(p)]));
  const faculties = facultiesRes.data ?? [];
  const facultyOf = (row: ListingRow) => {
    const known = faculties.find((f) => f.program_code === row.program && f.code === row.faculty);
    return known ? localName(known) : null;
  };
  // Two programmes may use one faculty code; the filter then covers both names.
  const facultyNames = (code: string) =>
    [...new Set(faculties.filter((f) => f.code === code).map(localName))].join(" / ") || code;
  const valueLabel: Record<FacetKey, (value: string) => string> = {
    program: (v) => programNames.get(v) ?? v,
    faculty: facultyNames,
    cohort: (v) => cohortLabel(v, locale, (number) => tDetail("cohortNumber", { number })) ?? v,
    year: (v) => v,
  };

  // ── The list ──────────────────────────────────────────────────────────────
  const rows = (reports.data ?? []).map(toListingRow);
  const { matched, facets } = filterListing(rows, query);
  const sort = resolveSort(query.sort);
  const sorted = [...matched].sort((a, b) => SORTERS[sort](a.report, b.report));
  const total = sorted.length;
  const pageSize = resolvePageSize(query.size);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(parsePageParam(firstParam(params.page)), totalPages);
  const paged = sorted.slice((page - 1) * pageSize, page * pageSize);
  const narrowed = isNarrowed(query);

  // ── The filters. One thesis leaves nothing to filter. ─────────────────────
  // "Faculty / Major" is worded on purpose: docs/PTEC-ENTITY-MAPPING.md §3.
  const groups: FilterGroup[] =
    rows.length < 2
      ? []
      : [
          ...FACETS.map((key) => ({
            key: key as string,
            heading: tFilters(key),
            options: facets[key].map((o) => ({ ...o, label: valueLabel[key](o.value) })),
          })),
          {
            key: "pdf",
            heading: tFilters("pdf"),
            options: facets.pdf.map((o) => ({ ...o, label: tList("pdfOption") })),
          },
        ]
          .filter((g) => g.options.length > 0)
          .map((g) => ({ ...g, showAll: tList("showAll", { count: g.options.length }) }));
  const pickers: FilterPicker[] =
    rows.length < 2
      ? []
      : PICKERS.filter((key) => facets[key].length > 0).map((key) => ({
          key,
          label: tFilters(key),
          any: tList(`any.${key}`),
          searchLabel: tList("selectSearchLabel", { label: tFilters(key) }),
          options: facets[key].map((o) => ({ value: o.value, label: `${o.value} (${o.count})` })),
        }));
  const inColumn = new Set([...groups, ...pickers].map((f) => f.key));
  const appliedCount = listingParams(query).filter(([key]) => inColumn.has(key)).length;

  // Everything the list has been narrowed to, each with its way back.
  const without = (patch: Partial<typeof query>) => listingHref(basePath, { ...query, ...patch });
  const narrowings: (AppliedFilter | false | "")[] = [
    query.q && { key: "q", label: tFilters("search"), value: query.q, href: without({ q: "" }) },
    ...FACETS.flatMap((key) =>
      query[key].map((value) => ({
        key,
        label: tFilters(key),
        value: valueLabel[key](value),
        href: without({ [key]: query[key].filter((v) => v !== value) }),
      })),
    ),
    query.pdf && { key: "pdf", label: tFilters("pdf"), value: tList("pdfOption"), href: without({ pdf: false }) },
    query.author && { key: "author", label: tFilters("author"), value: query.author, href: without({ author: "" }) },
    ...PICKERS.map(
      (key) => query[key] && { key, label: tFilters(key), value: query[key], href: without({ [key]: "" }) },
    ),
  ];
  const applied = narrowings.filter((f) => !!f);

  // The denominator is the canonical published total, so "3 of 41" agrees
  // with the figure every other page states.
  const countChoice = chooseCountLabel(total, stats?.theses ?? null, narrowed);
  const countLabel =
    countChoice.kind === "none"
      ? t("noResults")
      : countChoice.kind === "filtered"
        ? t("resultCountFiltered", { count: countChoice.count, total: countChoice.total })
        : t("resultCount", { count: countChoice.count });

  // Locale-aware CollectionPage + ItemList, only for the clean (indexable) listing.
  const collectionSchema = isVariant(params)
    ? null
    : thesesCollectionJsonLd({
        org: await getOrgIdentity(),
        locale,
        page,
        pageSize,
        total,
        name: t("collectionName"),
        description: t("collectionDescription"),
        theses: paged.map(({ report, authors, program }) => ({
          slug: report.slug ?? report.id,
          title: report.title,
          authors,
          year: getYear(report),
          program: program && (programNames.get(program) ?? program),
        })),
      });

  const pageParams: RawParams = {};
  for (const [key, value] of listingParams(query)) pageParams[key] = [pageParams[key] ?? [], value].flat();

  return shell(
    <>
      <PageJsonLd nodes={[collectionSchema]} />
      <HubIntro hub="theses" locale={locale} show={!narrowed && page === 1} className="mt-6 !max-w-none" />
      <FilteredListing
        basePath={basePath}
        params={listingParams(query)}
        order={PARAM_ORDER}
        groups={groups}
        pickers={pickers}
        total={total}
        countLabel={countLabel}
        appliedCount={appliedCount}
        labels={{
          filters: tList("filtersLabel"),
          filterHeading: tList("filterHeading"),
          applied: tList("activeFilters", { count: appliedCount }),
          apply: tList("apply"),
          showFewer: tList("showFewer"),
          showResults: tList("showTheses", { count: total }),
          pickers: tList("pickersHeading"),
          results: t("resultsHeading"),
          sortBy: tList("sortBy"),
          sortSearchLabel: tList("selectSearchLabel", { label: tList("sortBy") }),
          selectSearch: tList("selectSearch"),
          selectNone: tList("selectNone"),
        }}
        sort={sort}
        sortOptions={
          total > 1 ? (Object.keys(SORTERS) as SortKey[]).map((value) => ({ value, label: tList(`sort.${value}`) })) : []
        }
      >
        {applied.length > 0 && (
          <div className="border-b border-divider py-1.5">
            <AppliedFilters
              plain
              filters={applied}
              params={{}}
              basePath={basePath}
              heading={tList("filteredBy")}
              clearAllLabel={tList("clearAll")}
              clearHref={listingHref(basePath, clearFilters(query))}
              removeLabel={(f) => tList("removeFilter", { label: f.label, value: f.value })}
            />
          </div>
        )}
        {total === 0 ? (
          // The count line above already says that nothing was found.
          <Notice
            body={query.q ? tList("emptyQuery", { query: query.q }) : narrowed ? tList("emptyFilters") : tList("emptyAll")}
          >
            {narrowed && (
              <Link href="/theses" className={BUTTON_SECONDARY}>
                {tList("showEvery")}
              </Link>
            )}
            <Link
              href="/contact"
              className="focus-field inline-flex min-h-11 items-center rounded-sm font-semibold text-brand hover:underline"
            >
              {tList("askLibrarian")}
            </Link>
          </Notice>
        ) : (
          <ol>
            {paged.map((row) => (
              <ThesisRow
                key={row.report.id}
                row={row}
                programLabel={row.program && (programNames.get(row.program) ?? null)}
                facultyLabel={facultyOf(row)}
              />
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
        <ListingFoot />
      </FilteredListing>
    </>,
  );
}

/** Nothing to list: what happened, and the way on. */
function Notice({ title, body, children }: { title?: string; body: string; children: React.ReactNode }) {
  return (
    <div className="py-10 text-[16px] leading-[1.6] text-text-body lg:py-12 [&:lang(km)]:leading-[1.75]">
      {title && (
        <h2 className="mb-1.5 font-record text-[21px] font-semibold leading-[1.35] text-text-heading [&:lang(km)]:leading-[1.7]">
          {title}
        </h2>
      )}
      <p className="break-words">{body}</p>
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">{children}</div>
    </div>
  );
}
