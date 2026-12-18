// app/[locale]/(public)/(home)/page.tsx — the homepage, served at the locale
// root (/ and /km). The (home) route group exists so the homepage keeps its
// own loading/error boundaries without leaking them to sibling routes.
// Legacy /home URLs 308-redirect here in middleware.ts.
import { Suspense } from "react";
import type { Metadata } from "next";
import { preload } from "react-dom";
import { getMemberCountCached, getTrendingBooksCached, getTrendingTermsCached } from "@/lib/home-data";
import { getCollectionStats } from "@/lib/collection-stats";
import { resolveLibraryStatus } from "@/lib/about/status";
import { FOUNDING_YEAR } from "@/lib/about/content";
import { heroStats } from "@/lib/home/hero-stats";
import { toBookCardList } from "@/lib/books/card-data";
import { getPublishedPaths } from "@/app/actions/learning-paths";
import { getHomepagePhotos } from "@/lib/homepage-photos";
import { getTranslations, setRequestLocale } from "next-intl/server";
// ── Feature components ───────────────────────────────────────────────────────
import HomeHero from "@/components/ui/home/HomeHero";
import { HERO_BAND } from "@/lib/home/layout";
import { resolveHomePhotos } from "@/components/ui/home/home-photos";
import StartWithGoal from "@/components/ui/home/StartWithGoal";
import CollectionGrid from "@/components/ui/home/CollectionGrid";
import NewArrivals from "@/components/ui/home/NewArrivals";
import ForYouShelf from "@/components/ui/home/ForYouShelf";
import GrowTheCollection from "@/components/ui/home/GrowTheCollection";
import BrowseBooksSection from "@/components/ui/home/BrowseBooksSection";
import CategoryGrid from "@/components/ui/home/CategoryGrid";
import SubjectHubLinks from "@/components/ui/home/SubjectHubLinks";
import TrendingResearch from "@/components/ui/home/TrendingResearch";
import LatestPostsSection from "@/components/ui/home/LatestPostsSection";
import LibraryNow from "@/components/ui/home/LibraryNow";
import HeroPhotoGallery, { HERO_PHOTO_COUNT } from "@/components/ui/home/HeroPhotoGallery";
import NarrativeCards, { NARRATIVE_PHOTO_COUNT } from "@/components/ui/home/NarrativeCards";
import { getOrgIdentity, getSiteConfig } from "@/lib/system-settings/config";
import FaqSection, { homeFaqNode } from "@/components/ui/home/FaqSection";
import SignupCta from "@/components/ui/home/SignupCta";
import SignedOutOnly from "@/components/ui/home/SignedOutOnly";
import ContinueReadingSwap from "@/components/ui/home/ContinueReadingSwap";
import { localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";

import BrowseBooksSkeleton from "@/components/ui/home/skeletons/BrowseBooksSkeleton";
import LatestPostsSkeleton from "@/components/ui/home/skeletons/LatestPostsSkeleton";
import PageJsonLd from "@/components/seo/PageJsonLd";
import "./home-motion.css";

export const revalidate = 60;


export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const [t, org] = await Promise.all([
    getTranslations({ locale, namespace: "home" }),
    getOrgIdentity(),
  ]);
  // A search result and a social card reward opposite things, so they get
  // different strings rather than one doing both jobs badly.
  //
  // `seoTitle` is scanned against nine competitors in a result list, so it
  // leads with what people actually search for — free, digital library,
  // teachers, Cambodia — and carries the brand for name searches.
  //
  // `ogTitle` is usually already endorsed (someone shared the link), so
  // findability is no longer the job and the slogan can do its work. For a
  // Cambodian institution the Facebook/Telegram share is the larger share of
  // arrivals, so this is not the minor surface it looks like.
  //
  // twitter:* is set explicitly because Next falls back to the page <title>
  // otherwise, which would silently undo the split on X/Twitter cards. It goes
  // through buildTwitter() for a second reason found on production
  // 2026-09-20: this block declared `{ title, description }` with no `card`,
  // and `twitter` is replaced wholesale exactly like `openGraph`, so it
  // overwrote the root layout's `summary_large_image`. The site's most-shared
  // URL was publishing its 1200 x 630 landscape card as `twitter:card =
  // summary` — a small square crop — on / and /km alike.
  //
  // One object, used for both `alternates.canonical` and `openGraph.url`.
  const alternates = localeAlternates("/", locale);
  const openGraph = buildOpenGraph({
    locale,
    org,
    title: t("ogTitle"),
    description: t("ogDescription"),
    type: "website" as const,
    url: alternates.canonical,
  });
  return {
    title: t("seoTitle"),
    description: t("seoDescription"),
    alternates,
    openGraph,
    twitter: buildTwitter({
      card: "summary_large_image",
      title: t("ogTitle"),
      description: t("ogDescription"),
      images: openGraph.images,
    }),
  };
}

// ── Data fetchers ────────────────────────────────────────────────────────────
// Public list data comes from lib/home-data.ts (unstable_cache, 5-min TTL).
// NOTHING in this route may read cookies() or headers(). Suspense does not
// buy an exemption: without PPR, one cookie read anywhere in the tree makes the
// whole route render per request — which is exactly what the old
// <SignupCta>/<ForYouShelf> auth checks did. Both are now client islands fed by
// <SessionProvider>, and this page prerenders.

// ── Page ─────────────────────────────────────────────────────────────────────
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  // The locale comes from the route, and next-intl is told it here, in the
  // page itself. Without this, getTranslations()/getLocale() fall back to
  // reading request headers whenever the layout's setRequestLocale() has not
  // reached this segment — a dynamic API that turned the whole homepage into
  // a per-request render once the route-level loading boundary was removed
  // (SEO Phase 1, D9). next-intl's static-rendering rule: every page that
  // reads translations on the server calls setRequestLocale().
  const { locale } = await params;
  setRequestLocale(locale);

  // LCP: preload the hero band's photo (AVIF branch — ~95% of browsers; the
  // rest simply fetch it through <picture> without the head start). The
  // srcset and sizes are HomeHero's own constants, so the preload and the
  // <source> cannot drift apart and download the photo twice.
  preload("/home/bands/library-building-960.avif", {
    as: "image",
    type: "image/avif",
    imageSrcSet: HERO_BAND.avif,
    imageSizes: HERO_BAND.sizes,
    fetchPriority: "high",
  });

  const [trendingBooks, trendingTerms, paths, siteConfig, collectionStats, members, galleryPhotos, tPage] =
    await Promise.all([
      getTrendingBooksCached(),
      getTrendingTermsCached(),
      getPublishedPaths(),
      getSiteConfig(),
      getCollectionStats(),
      getMemberCountCached(),
      // Admin-managed gallery (/admin/homepage-photos), placed by category —
      // lib/home/photos.ts decides which slot each photo fills, and every
      // slot it cannot fill keeps the static set in public/home/.
      getHomepagePhotos(locale),
      getTranslations({ locale, namespace: "homePage" }),
    ]);
  const pageLocale = locale === "km" ? "km" : "en";
  const photos = resolveHomePhotos(galleryPhotos, tPage);

  // Opening hours are the PUBLISHED settings (System Settings → Hours), the
  // same ones the footer and /about/timings read. The status is computed here
  // for first paint and recomputed by the client every minute (the page is
  // cached for up to `revalidate` seconds).
  const hoursSpec = [...siteConfig.hours.openingHoursSpec];
  const openStatus = {
    initial: resolveLibraryStatus(new Date(), hoursSpec, siteConfig.hours.closures),
    spec: hoursSpec,
    closures: siteConfig.hours.closures,
  };

  // One narrowing for both shelves that render cards from this set. The
  // cards are client components, so this is the homepage's serialisation
  // boundary: `trendingBooks` is a full `Book[]`, and of its fields the card
  // renders 13.
  const trendingCards = toBookCardList(trendingBooks);
  // Legacy mosaic slices, until the Life gallery replaces them.
  const mosaicPhotos = galleryPhotos.slice(0, HERO_PHOTO_COUNT);
  const narrativePhotos = galleryPhotos.slice(HERO_PHOTO_COUNT, HERO_PHOTO_COUNT + NARRATIVE_PHOTO_COUNT);

  return (
    <div className="min-h-screen bg-bg-body">
      {/* The page's one JSON-LD document (SEO Phase 4): the college, library
          and website nodes, plus the FAQ below, which is read from the same
          strings as the visible accordion. */}
      <PageJsonLd nodes={[await homeFaqNode(locale)]} />

      {/* ════════ 1. HERO ════════ */}
      <HomeHero
        locale={pageLocale}
        institution={pageLocale === "km" ? siteConfig.name.km : siteConfig.name.en}
        collectionStats={collectionStats}
        stats={heroStats({ collection: collectionStats, members, foundingYear: FOUNDING_YEAR })}
        popular={trendingTerms}
        collage={photos.collage}
        openStatus={openStatus}
      />

      {/* ════════ START WITH YOUR GOAL — task-first discovery ════════════════
          Wired to real learning paths (or curated routes); no data round-trip
          beyond the paths already fetched above, so it renders immediately. */}
      <StartWithGoal paths={paths} />

      {/* Below-the-fold sections are wrapped in .cv-auto (content-visibility)
          so the browser skips their layout/paint work until scrolled near.
          Each reserves roughly its real height (--cv-reserve, phone / lg):
          measured on production 2026-09-24 at 412px and 1350px and rounded
          up ~10%. A reservation SMALLER than the section is not harmless —
          see .cv-auto in globals.css — so when a section grows, raise its
          number rather than trimming it. */}

      {/* ════════ BROWSE BY COLLECTION — the four collections as equal cards ══
          Answers "what is actually in here?" for the reader who cannot yet
          name what they want and so has nothing to type into the hero search.
          Collections and counts are read from the nav config and
          getCollectionStats() respectively — see the component header. */}
      <div className="cv-auto [--cv-reserve:1000px] lg:[--cv-reserve:560px]">
        <Suspense fallback={<div className="h-96 animate-pulse border-b border-divider/60 bg-paper" aria-hidden />}>
          <CollectionGrid />
        </Suspense>
      </div>

      {/* ════════ POPULAR / CONTINUE READING ════════
          The public "popular" shelf is server-rendered into the prerendered
          HTML; ContinueReadingSwap replaces it after hydration for the
          signed-in users who have reading in progress. Deciding this
          server-side is what used to make the whole homepage dynamic. */}
      <ContinueReadingSwap>
        <ForYouShelf popularBooks={trendingCards} />
      </ContinueReadingSwap>

      {/* ════════ COLLECTION PREVIEW — ≤8 cards, 4-per-row, tabbed ════════ */}
      <div className="cv-auto [--cv-reserve:1950px] lg:[--cv-reserve:1650px]">
        <Suspense fallback={<BrowseBooksSkeleton />}>
          <BrowseBooksSection trendingBooks={trendingCards} />
        </Suspense>
      </div>

      {/* ════════ BROWSE BY SUBJECT ════════ */}
      <div className="cv-auto [--cv-reserve:580px] lg:[--cv-reserve:600px]">
        <Suspense fallback={<div className="h-48 animate-pulse border-b border-divider/60 bg-bg-surface" aria-hidden />}>
          <CategoryGrid />
        </Suspense>
      </div>

      {/* ════════ SUBJECT HUBS + LEARNING PATHS — text links (WI-4) ════════
          The grid above links filtered listings (noindex); this band links
          the indexable hubs themselves and every published path. No cv-auto
          wrapper: a text band's height is known, and an under-reserved
          content-visibility box is what failed target-size here before. */}
      <Suspense fallback={null}>
        <SubjectHubLinks locale={locale} paths={paths} />
      </Suspense>

      {/* ════════ NEW THIS WEEK — chronological, across all three types ══════
          Purely "what arrived most recently". Since <ThisWeekAtPtec> was
          replaced by <GrowTheCollection>, this is the only curated-by-date
          band left, so it no longer has a sibling to differentiate from. */}
      <div className="cv-auto [--cv-reserve:1080px] lg:[--cv-reserve:830px]">
        <Suspense fallback={<div className="h-72 animate-pulse border-b border-divider/60 bg-paper" aria-hidden />}>
          <NewArrivals />
        </Suspense>
      </div>

      {/* ════════ TRENDING RESEARCH — top-5 theses by reader activity ════════ */}
      <div className="cv-auto [--cv-reserve:1000px] lg:[--cv-reserve:700px]">
        <Suspense fallback={<div className="h-64 animate-pulse border-b border-divider/60 bg-bg-surface" aria-hidden />}>
          <TrendingResearch />
        </Suspense>
      </div>

      {/* ════════ GROW THE COLLECTION — the contribution band ════════
          Replaces "This week at PTEC" / "New and noteworthy", which was a fifth
          view of the same handful of books the shelves above already showed
          (audit: 32 resource links on this page resolved to 16 unique items).
          This slot ASKS rather than displays, because the collection's real
          constraint is its size. Both doors land in the existing
          /admin/book-requests queue via the `kind` column from migration 0119. */}
      <div className="cv-auto [--cv-reserve:1000px] lg:[--cv-reserve:680px]">
        <Suspense fallback={<div className="h-80 animate-pulse border-b border-divider/60 bg-paper" aria-hidden />}>
          <GrowTheCollection />
        </Suspense>
      </div>

      {/* ════════ NEWS & EVENTS ════════
          The site's only news band now that <ThisWeekAtPtec> is gone — a
          featured post plus three more, with its own "view all posts" exit to
          /posts. */}
      <div className="cv-auto [--cv-reserve:1300px] lg:[--cv-reserve:1060px]">
        <Suspense fallback={<LatestPostsSkeleton />}>
          <LatestPostsSection />
        </Suspense>
      </div>

      {/* ════════ LIFE AT THE LIBRARY — admin-managed photo mosaic ════════
          Editorial, not decorative: it answers "is this place actually used?"
          Content comes from /admin/homepage-photos, so a new term's photos
          need no deploy. The section removes itself entirely when no photos
          are active. Together with <NarrativeCards> below it, it introduces
          <LibraryNow> — these are photographs of the room that section is
          inviting the reader into. */}
      <div className="cv-auto [--cv-reserve:1000px] lg:[--cv-reserve:650px]">
        <HeroPhotoGallery photos={mosaicPhotos} />
      </div>

      {/* ════════ FOCUS / DISCOVER / CONNECT — the gallery's second half ════
          Needs all three slots filled or it renders nothing. */}
      <div className="cv-auto [--cv-reserve:1000px] lg:[--cv-reserve:700px]">
        <NarrativeCards photos={narrativePhotos} />
      </div>

      {/* ════════ LIBRARY NOW — digital ↔ physical bridge (live open/closed) ════════ */}
      <div className="cv-auto [--cv-reserve:920px] lg:[--cv-reserve:620px]">
        <LibraryNow
          openingHoursSpec={[...siteConfig.hours.openingHoursSpec]}
          closures={siteConfig.hours.closures}
          mapPlaceUrl={siteConfig.links.mapPlace}
        />
      </div>

      {/* ════════ FAQ — six real front-desk questions + FAQPage schema ════════
          (JSON-LD inside stays in the HTML — content-visibility only skips
          rendering work, not markup, so the FAQPage schema is still crawled) */}
      <div className="cv-auto [--cv-reserve:760px] lg:[--cv-reserve:560px]">
        <FaqSection />
      </div>

      {/* ════════ CTA BANNER — logged-out visitors only ════════
          Public content; hidden client-side for signed-in users rather than
          gated on a server auth read (which would make this page dynamic). */}
      <SignedOutOnly>
        <SignupCta />
      </SignedOutOnly>
    </div>
  );
}
