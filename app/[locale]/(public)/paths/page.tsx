import type { Metadata } from "next";
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getPublishedPaths, getFeaturedPath } from "@/app/actions/learning-paths";
import { getCollectionStats } from "@/lib/collection-stats";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { breadcrumbSchema } from "@/lib/seo/schema";
import PathsCatalogueClient from "./_components/PathsCatalogueClient";
import PathCardSkeleton from "./_components/PathCardSkeleton";
import { parsePathsFilterParams, filterAndSortPaths, pathSubjects } from "@/lib/learning-paths/filter";
import {
  buildPathsListingMetadata,
  pathsCollectionJsonLd,
  type LearningPathSeoInput,
} from "@/lib/seo/learning-path-seo";
import { getOrgIdentity } from "@/lib/system-settings/config";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";

// ISR: this page renders no per-visit/per-user data (learner progress is fetched
// client-side inside PathsCatalogueClient, so the shell stays cacheable). getPublished-
// Paths is invalidated by the admin mutations via the "paths" tag.
export const revalidate = 3600;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { locale } = await params;
  // Any filter, search or sort parameter makes this a permutation of the hub.
  const raw = searchParams ? await searchParams : undefined;
  const hasFilters = ["level", "q", "sort", "subject"].some((key) => {
    const v = raw?.[key];
    return Array.isArray(v) ? v.some(Boolean) : Boolean(v);
  });
  const [t, stats, org] = await Promise.all([
    getTranslations({ locale, namespace: "paths" }),
    getCollectionStats(),
    getOrgIdentity(),
  ]);
  return buildPathsListingMetadata(
    locale,
    {
      title: t("seoTitle"),
      description: t("seoDescription"),
      isEmpty: stats?.learningPaths === 0,
      hasFilters,
    },
    org,
  );
}

export default async function LearningPathsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const rawParams = searchParams ? await searchParams : undefined;
  const filterParams = parsePathsFilterParams(rawParams);

  const [paths, featuredSummary, locale, t, stats] = await Promise.all([
    getPublishedPaths(),
    getFeaturedPath(),
    getLocale(),
    getTranslations("paths"),
    getCollectionStats(),
  ]);

  // Execute pure filter and sort on the server so initial HTML is fully filtered
  const filteredPaths = filterAndSortPaths(paths, filterParams);

  const pathTotal = stats?.learningPaths ?? paths.length;
  const distinct = new Map<string, number>();
  for (const p of paths) {
    for (const r of p.stepResources) {
      const prev = distinct.get(r.key);
      if (prev === undefined || (r.minutes ?? 0) > prev) distinct.set(r.key, r.minutes ?? 0);
    }
  }
  const totalResources = distinct.size;
  const totalHours = Math.round([...distinct.values()].reduce((sum, m) => sum + m, 0) / 60);

  const seoPaths: LearningPathSeoInput[] = paths.map((p) => ({
    slug: p.slug,
    title: p.title,
    titleKm: p.title_km,
    description: p.description,
    descriptionKm: p.description_km,
    audience: p.audience,
    coverUrl: p.cover_url,
  }));

  const collectionSchema = pathsCollectionJsonLd({
    org: await getOrgIdentity(),
    locale,
    name: t("collectionName"),
    description: t("collectionDescription"),
    paths: seoPaths,
  });

  const breadcrumbs = breadcrumbSchema(
    [
      { name: t("breadcrumbHome"), path: "/" },
      { name: t("breadcrumbPaths") },
    ],
    { locale },
  );

  const heroStats = [
    { value: pathTotal, label: t("statPaths") },
    { value: totalResources, label: t("statResources") },
    { value: totalHours, label: t("statHours") },
  ].filter((s) => s.value > 0);

  return (
    <div className="paths-page min-h-screen bg-bg-body">
      <PageJsonLd nodes={[paths.length > 0 ? collectionSchema : null, breadcrumbs]} />
      <div className="mx-auto w-full max-w-[1240px] px-5 py-8 lg:py-12">
        <BreadcrumbNav className="mb-6">
          <ol className="flex flex-wrap items-center gap-2 text-small text-text-muted">
            <li>
              <Link href="/" className="focus-field rounded-md transition-colors hover:text-brand">
                {t("breadcrumbHome")}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-text-heading">
              {t("breadcrumbPaths")}
            </li>
          </ol>
        </BreadcrumbNav>

        {/* ── Header ──
            The H1 is the page's name, "Teacher Learning Paths" — the same
            words as the <title> (SEO N5); it must keep matching it. One
            supporting line, then the collection's three figures as plain
            key facts: no icons, no illustration. */}
        <header className="mb-10 flex flex-col gap-8 border-b border-divider pb-8 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
          <div className="max-w-[640px]">
            <h1 className="text-h1 font-semibold text-text-heading lg:text-display">{t("eyebrow")}</h1>
            <p className="mt-4 text-body-lg text-text-body">{t("heroValueProp")}</p>
          </div>

          {heroStats.length > 0 && (
            <dl className="flex shrink-0 flex-wrap gap-x-10 gap-y-4">
              {heroStats.map((s) => (
                <div key={s.label} className="flex flex-col-reverse">
                  <dt className="text-small text-text-muted">{s.label}</dt>
                  <dd className="text-h2 font-semibold tabular-nums text-text-heading">
                    {s.value.toLocaleString()}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </header>

        {paths.length === 0 ? (
          <div className="rounded-card border border-divider bg-bg-surface px-5 py-12 text-center">
            <p className="text-h3 font-semibold text-text-heading">{t("emptyTitle")}</p>
            <p className="mt-2 text-body-md text-text-muted">{t("emptyHint")}</p>
          </div>
        ) : (
          <div id="paths-catalogue" className="scroll-mt-24">
            <Suspense fallback={<CatalogueSkeleton />}>
              <PathsCatalogueClient
                paths={filteredPaths}
                totalCount={paths.length}
                filterParams={filterParams}
                subjects={pathSubjects(paths)}
                featuredId={featuredSummary?.id ?? null}
              />
            </Suspense>
          </div>
        )}

        {/* ── Help ── */}
        <section
          aria-labelledby="paths-help-heading"
          className="mt-16 flex flex-col gap-5 rounded-card border border-divider p-6 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="max-w-[640px]">
            <h2 id="paths-help-heading" className="text-h3 font-semibold text-text-heading">
              {t("helpTitle")}
            </h2>
            <p className="mt-1 text-body-md text-text-body">{t("helpBody")}</p>
          </div>
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
            {/* Same deep link as the footer: opens the request dialog in the
                homepage's "Grow the collection" band. */}
            <Link
              href="/?action=request#contribute"
              className="focus-field inline-flex min-h-11 items-center justify-center rounded-md border border-divider bg-bg-surface px-4 text-label text-text-heading transition-colors duration-150 hover:border-brand/40"
            >
              {t("helpRequestBook")}
            </Link>
            <Link
              href="/contact"
              className="focus-field inline-flex min-h-11 items-center justify-center rounded-md bg-brand px-4 text-label text-brand-contrast transition-colors duration-150 hover:bg-brand-hover"
            >
              {t("helpAskLibrarian")}
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * Shaped like what actually arrives: the toolbar (search, level control,
 * selects), the count line, then the grid. It must not reserve the
 * "Continue" strip — that only exists for a signed-in learner.
 */
function CatalogueSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="mb-6 flex flex-col gap-3 lg:flex-row">
        <div className="paths-skeleton h-11 w-full rounded-md lg:max-w-xs" />
        <div className="paths-skeleton h-11 w-full rounded-md lg:w-96" />
        <div className="paths-skeleton h-11 w-full rounded-md lg:ml-auto lg:w-44" />
      </div>
      <div className="paths-skeleton mb-6 h-4 w-40 rounded-md" />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <PathCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
