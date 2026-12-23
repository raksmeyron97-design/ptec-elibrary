import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { buildListingMetadata, parsePageParam } from "@/lib/seo/listing-metadata";
import { postsCollectionJsonLd, POSTS_FALLBACK_OG_IMAGE } from "@/lib/seo/posts-seo";
import { ClientNavWrapper, FilterLink } from "@/components/ui/books/ClientNavWrapper";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";
import Pagination from "@/components/ui/core/Pagination";
import {
  getPostsPage,
  getFeaturedPost,
  getNextEvent,
  getPostsFacets,
  resolvePostsPageSize,
  POSTS_PAGE_SIZE_OPTIONS,
  type PostsListParams,
} from "@/lib/posts-data";
import { deriveEventStatus } from "@/lib/posts/event-status";
import PostCard from "@/components/ui/posts/PostCard";
import FeaturedPost from "@/components/ui/posts/FeaturedPost";
import PostsSearch from "@/components/ui/posts/PostsSearch";
import NextEvent from "@/components/ui/posts/NextEvent";
import PostsEmptyState from "@/components/ui/posts/PostsEmptyState";
import PostsFilterBar from "@/components/ui/posts/PostsFilterBar";
import PostsList from "@/components/ui/posts/PostsList";
import PostsMotion from "@/components/ui/posts/PostsMotion";
import { getOrgIdentity } from "@/lib/system-settings/config";
import HubIntro from "@/components/seo/HubIntro";
import SparseCollectionNotice from "@/components/seo/SparseCollectionNotice";
import "@/components/ui/posts/posts.css";

type SearchParams = {
  q?: string;
  category?: string;
  year?: string;
  when?: string;
  sort?: string;
  page?: string;
  size?: string;
};

function hasActiveFilters(p: SearchParams): boolean {
  return !!(p.q || (p.category && p.category !== "All") || p.year || p.when || p.sort);
}

// ── Metadata ────────────────────────────────────────────────────────────────
export async function generateMetadata({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<SearchParams>;
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const { locale } = await routeParams;
  const t = await getTranslations({ locale, namespace: "posts" });
  const page = parsePageParam(sp.page);
  const filters = hasActiveFilters(sp);

  // Out-of-range detection only matters for the clean, indexable listing.
  let outOfRange = false;
  if (!filters && page > 1) {
    const { items } = await getPostsPage({}, page, resolvePostsPageSize(sp.size));
    outOfRange = items.length === 0;
  }
  // An empty collection is a soft-404, like /journals (SEO Phase 3.8). The
  // first page is the cached read the page itself makes.
  let isEmpty = false;
  if (!filters) {
    const { total } = await getPostsPage({}, 1, resolvePostsPageSize(sp.size));
    isEmpty = total === 0 && !(await getFeaturedPost());
  }

  return buildListingMetadata({
    org: await getOrgIdentity(),
    path: "/posts",
    locale,
    title: t("title"),
    description: t("metaDescription"),
    page,
    hasFilters: filters,
    image: POSTS_FALLBACK_OG_IMAGE,
    imageAlt: t("title"),
    pageLabel: t("pageLabel"),
    outOfRange,
    isEmpty,
  });
}

// ── Page ────────────────────────────────────────────────────────────────────
export default async function PostsPage({
  searchParams,
  params: routeParams,
}: {
  searchParams: Promise<SearchParams>;
  params: Promise<{ locale: string }>;
}) {
  const sp = await searchParams;
  const { locale } = await routeParams;
  const t = await getTranslations({ locale, namespace: "posts" });
  const tNav = await getTranslations({ locale, namespace: "nav" });

  const basePath = locale === "km" ? "/km/posts" : "/posts";
  const requestedPage = Math.max(1, Number(sp.page) || 1);
  const pageSize = resolvePostsPageSize(sp.size);
  const filters = hasActiveFilters(sp);
  const cleanView = !filters;

  const facets = await getPostsFacets();
  // Fresh request-time status derivation (outside the cached data layer).
  const now = new Date();
  const [featured, upcoming] = cleanView ? await Promise.all([getFeaturedPost(), getNextEvent()]) : [null, null];
  // The cached answer can outlive the event's start by a few minutes, and the
  // lead story may be this very event.
  const nextEvent =
    featured && upcoming?.event && upcoming.id !== featured.id && deriveEventStatus(upcoming.event, now) === "upcoming"
      ? upcoming
      : null;
  const lead = [featured, nextEvent].filter((p) => p !== null);
  const showLead = requestedPage === 1 && !!featured;

  // Fixed key order → stable unstable_cache key.
  const listParams: PostsListParams = {
    q: sp.q,
    category: sp.category,
    year: sp.year,
    when: sp.when,
    sort: sp.sort,
    // Keep what is shown above the list out of it across every clean-view page,
    // so totals stay consistent as the reader pages through.
    excludeIds: lead.length > 0 ? lead.map((p) => p.id) : undefined,
  };

  const { items, total } = await getPostsPage(listParams, requestedPage, pageSize);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const featuredStatus = featured?.event ? deriveEventStatus(featured.event, now) : null;

  const sortOptions = [
    { value: "newest", label: t("sortNewest") },
    { value: "oldest", label: t("sortOldest") },
    { value: "most-viewed", label: t("sortMostViewed") },
  ];

  // Structured data only for the clean, in-range listing (schema URL must equal
  // the canonical URL; filtered/empty variants are noindex anyway).
  const showSchema = cleanView && items.length > 0 && requestedPage <= totalPages;
  const collectionSchema = showSchema
    ? postsCollectionJsonLd({
        org: await getOrgIdentity(),
        locale,
        page: requestedPage,
        pageSize,
        total: total + (showLead ? lead.length : 0),
        name: t("title"),
        description: t("metaDescription"),
        items: [
          ...(showLead ? lead.map((p) => ({ slug: p.slug, title: p.title })) : []),
          ...items.map((i) => ({ slug: i.slug, title: i.title })),
        ],
      })
    : null;

  const listingBreadcrumb = breadcrumbSchema([
    { name: tNav("home"), path: "/" },
    { name: t("title") },
  ], { locale });

  const shownIds = items.map((i) => i.id).join(" ");

  return (
    <ClientNavWrapper>
      <PageJsonLd nodes={[listingBreadcrumb, collectionSchema ? collectionSchema : null]} />
      <PostsMotion signature={shownIds} />

      <div className="posts-page min-h-screen bg-bg-app">
        <div className="page-container pb-16 pt-6">
          <BreadcrumbNav className="flex items-center gap-2 text-[14px] text-text-muted">
            <Link href="/" className="rounded-sm transition-colors hover:text-brand hover:underline">
              {tNav("home")}
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{t("title")}</span>
          </BreadcrumbNav>

          <header className="mt-5 flex flex-col gap-x-16 gap-y-5 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0 flex-1">
              <h1 className="post-head font-record text-[clamp(32px,4.4vw,50px)] font-bold leading-[1.18] text-brand [&:lang(km)]:leading-[1.5]">
                {t("title")}
              </h1>
              <p className="post-head-2 mt-2 text-[17px] text-text-body">{t("pageDescription")}</p>
              <HubIntro hub="posts" locale={locale} show={cleanView && requestedPage === 1} className="mt-2" />
            </div>
            <div className="post-head-2 w-full md:max-w-[440px]">
              <PostsSearch
                basePath={basePath}
                placeholder={t("searchPlaceholder")}
                label={t("searchLabel")}
                clearLabel={t("clearSearch")}
              />
            </div>
          </header>

          {showLead && featured && (
            <div className="mt-9">
              <FeaturedPost
                post={featured}
                eventStatus={featuredStatus}
                locale={locale}
                aside={nextEvent && <NextEvent post={nextEvent} locale={locale} now={now} />}
              />
            </div>
          )}

          <section aria-labelledby="posts-list-heading" className="mt-9">
            <h2 id="posts-list-heading" className="sr-only">{t("title")}</h2>
            <PostsFilterBar
              basePath={basePath}
              category={sp.category}
              year={sp.year}
              when={sp.when}
              sort={sp.sort}
              categories={facets.categories}
              years={facets.years}
              totalCount={facets.total}
              sortOptions={sortOptions}
            />

            {/* Always in the page, so a screen reader hears the count change. */}
            <div className={`flex flex-wrap items-center gap-x-5 text-[14.5px] text-text-muted ${filters ? "min-h-12" : ""}`}>
              <p role="status" className="tabular-nums">
                {filters && total > 0 ? t("resultCount", { count: total }) : ""}
              </p>
              {filters && total > 0 && (
                <FilterLink
                  href={basePath}
                  className="focus-field inline-flex min-h-11 items-center rounded-sm font-semibold text-brand hover:underline"
                >
                  {t("clearFilters")}
                </FilterLink>
              )}
            </div>

            {items.length > 0 ? (
              <PostsList
                signature={shownIds}
                className={`grid grid-cols-1 md:grid-cols-2 md:gap-x-8 md:gap-y-11 lg:grid-cols-3 ${filters ? "md:mt-1" : "md:mt-7"}`}
              >
                {items.map((post, i) => (
                  <li key={post.id} data-id={post.id} data-rise className="min-w-0 max-md:border-b max-md:border-divider">
                    <PostCard
                      post={post}
                      eventStatus={post.event ? deriveEventStatus(post.event, now) : null}
                      locale={locale}
                      priority={!showLead && i < 3}
                      row
                    />
                  </li>
                ))}
              </PostsList>
            ) : (
              <PostsEmptyState basePath={basePath} filtered={filters} query={sp.q} />
            )}
          </section>

          <Pagination
            currentPage={requestedPage}
            totalPages={totalPages}
            totalItems={total}
            pageSize={pageSize}
            searchParams={sp as Record<string, string | undefined>}
            basePath={basePath}
            pageSizeOptions={[...POSTS_PAGE_SIZE_OPTIONS]}
          />
          {/* A young collection says what the library is for and where the
              rest of it is (SEO Phase 3.8) — on the unfiltered list only. */}
          <SparseCollectionNotice
            hub="posts"
            total={cleanView ? total + lead.length : null}
            locale={locale}
            show={cleanView && requestedPage === 1}
          />
        </div>
      </div>
    </ClientNavWrapper>
  );
}
