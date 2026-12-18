// components/ui/home/HomeHero.tsx
//
// Section 1 of the homepage: the library building under a navy veil, the
// title and search on the left, a collage of the reading rooms on the right,
// and the library's figures in a panel along the bottom.
//
// It replaces six components (HeroConstellation, AskLibraryHero, HeroBookStack,
// QuickAccessRow, MobileFeaturedStrip, TrustBar): one search, three ways in,
// four figures.
//
// Every figure and the open/closed line come from data — getCollectionStats(),
// the profiles count, FOUNDING_YEAR, the published opening hours — never from
// this file. The only client code is the search (HomeSearch) and the
// minute-by-minute status (OpenStatusText).

import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Eyebrow } from "@/components/about/primitives";
import type { PublicCollectionStats } from "@/lib/collection-stats";
import type { AboutLibraryStatus } from "@/lib/about/status";
import type { HoursClosure } from "@/lib/system-settings/types";
import { HERO_STAT_COLUMNS, type HeroStat } from "@/lib/home/hero-stats";
import HomeSearch from "./HomeSearch";
import { SCOPES, type ScopeId } from "@/lib/home/search-scopes";
import OpenStatusText from "./OpenStatusText";
import { LIBRARY_NOW_ANCHOR, keyWordOnDark } from "./kit";
import type { HomePhoto } from "./home-photos";

/** Band photo variants (scripts/optimize-home-photos.mjs). The page preloads
 *  the AVIF set with these EXACT strings — a different `sizes` resolves a
 *  different candidate and the photo downloads twice. */
export const HERO_BAND = {
  avif: "/home/bands/library-building-640.avif 640w, /home/bands/library-building-960.avif 960w, /home/bands/library-building-1440.avif 1440w",
  webp: "/home/bands/library-building-640.webp 640w, /home/bands/library-building-960.webp 960w, /home/bands/library-building-1440.webp 1440w",
  fallback: "/home/bands/library-building-960.webp",
  // Phones show it as a 420px-tall strip (≈630px wide at its 3:2); from lg it
  // covers the whole band. Phones are deliberately UNDER-declared at 320px:
  // `sizes` is multiplied by the pixel ratio, so the honest 630px sent a 3x
  // phone for the 1440w file at high priority, contending with the
  // render-blocking stylesheet (the previous hero measured this). 320x3 = 960;
  // behind a 55–96% navy veil the difference does not show.
  sizes: "(max-width: 767px) 320px, (max-width: 1023px) 630px, 100vw",
  width: 1440,
  height: 959,
} as const;

// The collage's cells: a tall photo, a short one dropped 28px, a tall one
// dropped 42px, and a short one — the mockup's offset grid, so the four read
// as a wall of pictures rather than a table.
const COLLAGE_CELLS = [
  "lg:row-span-2",
  "lg:mt-7 lg:-mb-7",
  "lg:row-span-2 lg:mt-[42px]",
  "",
] as const;

export default async function HomeHero({
  locale,
  institution,
  collectionStats,
  stats,
  popular,
  collage,
  openStatus,
}: {
  locale: "en" | "km";
  /** Institution name in the page's language, from the published settings. */
  institution: string;
  collectionStats: PublicCollectionStats | null;
  stats: HeroStat[];
  popular: string[];
  collage: HomePhoto[];
  openStatus: { initial: AboutLibraryStatus; spec: string[]; closures: HoursClosure[] };
}) {
  const other = locale === "km" ? "en" : "km";
  const [t, tOther, tSearch] = await Promise.all([
    getTranslations({ locale, namespace: "homePage" }),
    getTranslations({ locale: other, namespace: "homePage" }),
    getTranslations({ locale, namespace: "search" }),
  ]);

  const plain = (chunks: React.ReactNode) => chunks;
  const searchAction = locale === "km" ? "/km/search" : "/search";
  const scopeLabels = Object.fromEntries(SCOPES.map((s) => [s.id, tSearch(s.labelKey)])) as Record<ScopeId, string>;

  const statLabel: Record<HeroStat["key"], string> = {
    digital: t("statDigitalLabel"),
    physical: t("statShelvesLabel"),
    since: t("statSinceLabel"),
    members: t("statMembersLabel"),
  };
  const format = (stat: HeroStat) =>
    (stat.plain
      ? String(stat.value)
      : new Intl.NumberFormat(locale === "km" ? "km-u-nu-latn" : locale).format(stat.value)) + stat.suffix;

  return (
    <section aria-labelledby="home-hero-title" className="hm-band hm-hero text-white">
      {/* The building. Decorative (the veil carries the text's contrast), and
          the LCP image: eager, high priority, preloaded by the page. */}
      <div className="hm-band-media" aria-hidden>
        <picture>
          <source type="image/avif" srcSet={HERO_BAND.avif} sizes={HERO_BAND.sizes} />
          <source type="image/webp" srcSet={HERO_BAND.webp} sizes={HERO_BAND.sizes} />
          <img
            src={HERO_BAND.fallback}
            alt=""
            width={HERO_BAND.width}
            height={HERO_BAND.height}
            fetchPriority="high"
            decoding="async"
          />
        </picture>
      </div>
      <div className="hm-band-veil" aria-hidden />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-[1] overflow-clip">
        <div className="hm-grid absolute inset-0" />
        {/* The college seal, barely there, off the top-right corner. */}
        <Image
          src="/home/ptec-seal-white.webp"
          alt=""
          width={512}
          height={512}
          sizes="720px"
          className="absolute -right-40 -top-28 hidden w-[720px] max-w-none opacity-5 lg:block"
        />
        <div className="absolute inset-x-0 bottom-0 h-0.5 bg-linear-to-r from-transparent via-accent to-transparent" />
      </div>

      <div className="page-container pb-12 pt-10 sm:pt-14 lg:pb-[72px] lg:pt-[88px]">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)] lg:items-center lg:gap-10 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] xl:gap-16">
          <div className="hm-intro min-w-0">
            <Eyebrow tone="onDark" className="hm-eyebrow mb-3">
              {institution}
            </Eyebrow>
            {/* The title in the other language, small, above the H1: Khmer
                over the English title on /, English over the Khmer on /km. */}
            <p
              lang={other}
              className={`about-wrap mb-2 text-white/80 ${
                other === "km"
                  ? "font-kh text-[17px] leading-[1.7] lg:text-[20px]"
                  : "text-[15px] leading-[1.5] lg:text-[17px]"
              }`}
            >
              {tOther.rich("heroTitle", { k: plain })}
            </p>
            <h1
              id="home-hero-title"
              className={`about-title about-wrap font-record font-bold text-white ${
                locale === "km"
                  ? "text-[34px] leading-[1.5] lg:text-[52px]"
                  : "text-[40px] leading-[1.05] tracking-[-0.01em] lg:text-[62px]"
              }`}
            >
              {t.rich("heroTitle", { k: keyWordOnDark })}
            </h1>
            <p className="about-copy about-wrap mt-5 max-w-[560px] text-[16px] text-white/85 lg:mt-[22px] lg:text-[18px]">
              {t("heroIntro")}
            </p>
            <HomeSearch
              action={searchAction}
              labels={{
                field: t("heroSearchLabel"),
                placeholder: t("heroSearchPlaceholder"),
                scope: t("searchScopeLabel"),
                submit: tSearch("searchButton"),
                popular: t("heroPopular"),
                popularTerm: t("heroPopularTerm", { term: "{term}" }),
              }}
              scopeLabels={scopeLabels}
              popular={popular.slice(0, 5)}
            />
            <p className="about-wrap mt-3 text-[13px] text-white/75">
              {t("heroSearchHint")}{" "}
              <Link href="/search" className="font-semibold text-gold-200 underline-offset-4 hover:underline">
                {t("heroAdvanced")}
              </Link>
            </p>

            <nav aria-label={t("quickLinksLabel")} className="mt-8 grid border-t border-white/20 sm:grid-cols-3">
              <QuickLink href="/books" title={t("quickEbooks")}>
                {collectionStats && collectionStats.books > 0
                  ? t("quickEbooksCount", { count: collectionStats.books })
                  : null}
              </QuickLink>
              <QuickLink href="/theses" title={t("quickTheses")} divided>
                {t("quickThesesNote")}
              </QuickLink>
              <QuickLink href={`#${LIBRARY_NOW_ANCHOR}`} title={t("quickVisit")} divided anchor>
                <OpenStatusText
                  initialStatus={openStatus.initial}
                  spec={openStatus.spec}
                  closures={openStatus.closures}
                  locale={locale}
                />
              </QuickLink>
            </nav>
          </div>

          <figure className="m-0 min-w-0">
            {/* Phones: a sideways strip that snaps photo by photo. From lg:
                the offset 2×3 wall. */}
            <div className="hm-collage -mx-[var(--page-gutter)] flex snap-x snap-mandatory gap-3 overflow-x-auto px-[var(--page-gutter)] pb-1 [scrollbar-width:none] lg:mx-0 lg:grid lg:grid-cols-2 lg:grid-rows-[150px_150px_150px] lg:gap-3.5 lg:overflow-visible lg:px-0 lg:pb-0 xl:grid-rows-[170px_170px_170px]">
              {collage.map((photo, i) => (
                <div
                  key={photo.key}
                  className={`hm-photo hm-zoom h-[200px] w-[260px] shrink-0 snap-start rounded-[14px] border border-white/20 lg:h-auto lg:w-auto ${COLLAGE_CELLS[i] ?? ""}`}
                >
                  <Image
                    src={photo.src}
                    alt={photo.alt}
                    width={photo.width}
                    height={photo.height}
                    sizes="(max-width: 1023px) 260px, (max-width: 1440px) 22vw, 320px"
                    priority={i === 0}
                    {...(photo.blurDataURL ? { placeholder: "blur" as const, blurDataURL: photo.blurDataURL } : {})}
                  />
                </div>
              ))}
            </div>
            <figcaption className="about-wrap mt-4 text-[13px] text-white/75 lg:mt-[18px]">
              {t("heroCollageCaption")}
            </figcaption>
          </figure>
        </div>

        {stats.length > 0 && (
          <dl
            aria-label={t("statsLabel")}
            className={`hm-stats mt-10 grid ${stats.length === 1 ? "grid-cols-1" : "grid-cols-2"} overflow-clip rounded-2xl border border-white/15 bg-[color-mix(in_srgb,var(--ptec-plate)_88%,black)] shadow-[0_24px_60px_rgb(6_11_26/0.4)] lg:mt-16 ${
              HERO_STAT_COLUMNS[stats.length] ?? HERO_STAT_COLUMNS[4]
            }`}
          >
            {stats.map((stat, i) => (
              <div
                key={stat.key}
                data-hero-stat={stat.key}
                className={`flex flex-col-reverse justify-end px-5 py-6 lg:px-8 lg:pb-7 lg:pt-[30px] ${
                  i % 2 === 1 ? "border-l border-white/15" : ""
                } ${i >= 2 ? "border-t border-white/15 lg:border-t-0" : ""} ${
                  i === 2 ? "lg:border-l" : ""
                }`}
              >
                <dt className="about-wrap mt-2.5 text-[13px] leading-[1.5] text-white/80 lg:text-[14px]">
                  {statLabel[stat.key]}
                </dt>
                <dd className="before:mb-[18px] before:block before:h-0.5 before:w-7 before:bg-accent before:content-['']">
                  <span
                    className="hm-count font-record text-[36px] font-bold leading-none text-gold-200 tabular-nums lg:text-[46px]"
                    data-suffix={stat.suffix || undefined}
                    data-plain={stat.plain ? "" : undefined}
                    style={{ "--hm-to": stat.value, "--hm-from": stat.from } as React.CSSProperties}
                  >
                    {format(stat)}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}

function QuickLink({
  href,
  title,
  children,
  divided = false,
  anchor = false,
}: {
  href: string;
  title: string;
  children: React.ReactNode;
  divided?: boolean;
  /** An in-page anchor: a plain <a>, never the localized Link ("/km#visit"). */
  anchor?: boolean;
}) {
  const className = `hm-row flex min-h-14 items-center justify-between gap-2.5 border-b border-white/20 py-3.5 text-white no-underline hover:bg-white/5 sm:border-b-0 sm:pb-1 sm:pt-4 sm:pr-[18px] ${
    divided ? "sm:border-l sm:pl-[18px]" : ""
  }`;
  const body = (
    <>
      <span className="min-w-0">
        <span className="about-wrap block text-[15px] font-semibold">{title}</span>
        {children && <span className="about-wrap mt-0.5 block text-[13px] text-white/75">{children}</span>}
      </span>
      <ArrowRight aria-hidden className="hm-go size-[18px] shrink-0 text-gold-200" />
    </>
  );
  return anchor ? (
    <a href={href} className={className}>
      {body}
    </a>
  ) : (
    <Link href={href} className={className}>
      {body}
    </Link>
  );
}
