import type { Metadata } from "next";
import { Suspense } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { getPublishedPaths, getFeaturedPath } from "@/app/actions/learning-paths";
import { getCollectionStats } from "@/lib/collection-stats";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { breadcrumbSchema } from "@/lib/seo/schema";
import PathsCatalogueClient from "./_components/PathsCatalogueClient";
import { CatalogueSkeleton } from "@/components/ui/skeletons/PathsSkeleton";
import PathsHero from "./_components/PathsHero";
import { getPathCovers } from "@/lib/learning-paths/path-covers";
import {
  buildPathsListingMetadata,
  pathsCollectionJsonLd,
  type LearningPathSeoInput,
} from "@/lib/seo/learning-path-seo";
import { getOrgIdentity } from "@/lib/system-settings/config";
import HelpBand from "@/components/ui/books/listing/HelpBand";
import { plusJakarta } from "@/app/fonts";
import "@/components/ui/books/listing/listing-motion.css";
import "./_components/paths.css";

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
  const hasFilters = ["level", "q", "sort", "subject", "track", "view"].some((key) => {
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
  // The catalogue reads the address itself (useSearchParams). Awaiting it here
  // keeps this a per-request render, so a filtered link arrives filtered in
  // the HTML instead of falling back to the Suspense skeleton.
  await searchParams;

  const [paths, featured, locale, stats] = await Promise.all([
    getPublishedPaths(),
    getFeaturedPath(),
    getLocale(),
    getCollectionStats(),
  ]);
  const [t, tOther, tNav, covers] = await Promise.all([
    getTranslations("paths"),
    getTranslations({ locale: locale === "km" ? "en" : "km", namespace: "paths" }),
    getTranslations("nav"),
    getPathCovers(paths),
  ]);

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
    <div className={`paths-page ${plusJakarta.variable} min-h-screen bg-bg-body font-ui`}>
      <PageJsonLd nodes={[paths.length > 0 ? collectionSchema : null, breadcrumbs]} />

      <PathsHero
        locale={locale}
        title={t.rich("heroTitle", { key: (chunks) => <span className="text-gold-200">{chunks}</span> })}
        otherTitle={tOther("eyebrow")}
        intro={t("heroValueProp")}
        stats={heroStats}
        trail={[{ name: t("breadcrumbHome"), href: "/" }, { name: tNav("digitalLibraryTitle") }, { name: t("breadcrumbPaths") }]}
        featured={featured}
        covers={featured ? (covers[featured.id] ?? []) : []}
        t={t}
      />

      <div className="page-container pb-14 pt-9 lg:pb-20 lg:pt-[60px]">
        {paths.length === 0 ? (
          <div className="border-y border-divider px-5 py-12 text-center">
            <p className="text-h3 font-semibold text-text-heading">{t("emptyTitle")}</p>
            <p className="mt-2 text-body-md text-text-muted">{t("emptyHint")}</p>
          </div>
        ) : (
          <div id="paths-catalogue" className="scroll-mt-24">
            <Suspense fallback={<CatalogueSkeleton />}>
              <PathsCatalogueClient paths={paths} covers={covers} featuredId={featured?.id ?? null} />
            </Suspense>
          </div>
        )}
      </div>

      <HelpBand km={locale === "km"} labels={{ title: t("helpTitle"), text: t("helpBody"), ask: t("helpAskLibrarian") }} />
    </div>
  );
}
