import type { Metadata } from "next";
import type { ReactNode } from "react";
import Image from "next/image";
import { ArrowRight, MapPin, Phone } from "lucide-react";
import { localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import { getOrgIdentity, getSiteConfig } from "@/lib/system-settings/config";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { libraryNameFor } from "@/lib/seo/brand";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { Link } from "@/i18n/navigation";
import { getCollectionStats } from "@/lib/collection-stats";
import { dayName } from "@/lib/system-settings/hours";
import {
  formatClock,
  formatDate,
  formatMonth,
  formatNumber,
  formatSourcedNumber,
  localized,
  toAboutLocale,
  type AboutLocale,
} from "@/lib/about/format";
import { resolveLibraryStatus } from "@/lib/about/status";
import { groupWeeklySpec, minutesToHHMM } from "@/lib/about/schedule";
import { ABOUT_NAV } from "@/lib/about/nav";
import {
  ABOUT_HERO_PHOTOS,
  CORE_VALUES,
  DERL_NEWS,
  JOURNEY_ACHIEVEMENTS,
  LIBRARY_MISSION,
  LIBRARY_MOTTO,
  LIBRARY_SERVICES,
  LIBRARY_VISION,
  PHYSICAL_COLLECTION,
  PRESS_BACKGROUND_PHOTO,
  PRESS_BULLETIN_TITLES,
  PRESS_DESCRIPTION,
  PRESS_PHOTOS,
} from "@/lib/about/content";
import type { AboutPhoto, DerlNewsItem } from "@/lib/about/types";
import LibraryOpenStatus from "@/components/about/LibraryOpenStatus";
import {
  ActionRow,
  AboutArrowLink,
  AboutExternalAction,
  AboutLinkAction,
} from "@/components/about/actions";
import {
  EmphasisedText,
  Eyebrow,
  FactList,
  GOLD,
  StatRow,
  accent,
  secondaryText,
} from "@/components/about/primitives";

// The hero carries a live open/closed line. The client refreshes it every
// minute; this keeps the server-rendered first paint (and the line a reader
// without JavaScript sees) within five minutes of true, as on /about/timings.
export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const [{ locale }, org] = await Promise.all([params, getOrgIdentity()]);
  const t = await getTranslations({ locale, namespace: "about" });
  const alternates = localeAlternates("/about", locale);
  // Per-locale title and description (docs/seo/AUDIT-VERIFICATION.md N2): the
  // English URL carried a hard-coded Khmer title with the brand twice
  // ("អំពីបណ្ណាល័យ — PTEC e-Library · PTEC Library"), and /km an English
  // description. Both now come from approved copy: the "About the library"
  // eyebrow, and the heading and tagline this page already shows.
  const title = t("eyebrow");
  const description =
    locale === "km"
      ? "បណ្ណាល័យវិទ្យាស្ថានគរុកោសល្យរាជធានីភ្នំពេញ — ប្រភពចំណេះដឹង និងការស្រាវជ្រាវ សម្រាប់ឧត្តមភាពគរុកោសល្យសតវត្សទី២១។"
      : "The Library of Phnom Penh Teacher Education College — knowledge, research, and innovation for 21st-century teacher education.";
  const socialTitle = `${title} — ${libraryNameFor(org, locale)}`;
  const socialDescription = description;
  const openGraph = buildOpenGraph({
    locale,
    org,
    title: socialTitle,
    description: socialDescription,
    type: "website" as const,
    url: alternates.canonical,
  });
  return {
    title,
    description,
    alternates,
    openGraph,
    twitter: buildTwitter({
      card: "summary_large_image",
      title: socialTitle,
      description: socialDescription,
      images: openGraph.images,
    }),
  };
}

/* ────────────────────────────────────────────────────────────────────────────
   Layout pieces
   ──────────────────────────────────────────────────────────────────────────── */

const WRAP = "mx-auto max-w-[1200px] px-5 sm:px-8";

/** A full-width band of the landing page: one background, a hairline above. */
function Band({
  id,
  children,
  className = "",
  ruled = true,
}: {
  id: string;
  children: ReactNode;
  className?: string;
  ruled?: boolean;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={`scroll-mt-24 ${ruled ? "border-t border-divider" : ""} ${className}`}
    >
      <div className={`${WRAP} py-12 lg:py-20`}>{children}</div>
    </section>
  );
}

/** Eyebrow, H2 and an optional intro — the head of every titled band. */
function BandHeading({
  id,
  eyebrow,
  title,
  intro,
  tone = "brand",
}: {
  id: string;
  eyebrow: string;
  title: string;
  intro?: string;
  tone?: "brand" | "onDark";
}) {
  return (
    <div className="min-w-0">
      <Eyebrow tone={tone}>{eyebrow}</Eyebrow>
      <h2
        id={`${id}-heading`}
        className={`about-title about-wrap mt-2.5 font-record text-[28px] font-semibold leading-[1.2] lg:text-[36px] ${
          tone === "onDark" ? "text-white" : "text-brand"
        }`}
      >
        {title}
      </h2>
      {intro && (
        <p
          className={`about-copy about-measure mt-3 text-[15px] lg:text-[16px] ${
            tone === "onDark" ? "text-white/85" : "text-text-muted"
          }`}
        >
          {intro}
        </p>
      )}
    </div>
  );
}

function Photo({
  photo,
  locale,
  sizes,
  className = "",
  preload = false,
  decorative = false,
}: {
  photo: AboutPhoto;
  locale: AboutLocale;
  sizes: string;
  className?: string;
  preload?: boolean;
  decorative?: boolean;
}) {
  const alt = decorative ? null : localized(photo.alt, locale);
  return (
    <div className={`relative overflow-hidden rounded-xl bg-surface-brand-soft ${className}`}>
      <Image
        src={photo.src}
        alt={alt?.text ?? ""}
        fill
        sizes={sizes}
        preload={preload}
        className="object-cover"
      />
    </div>
  );
}

/** "7 December 2026" or "December 2026", depending on what the source gives. */
function newsDate(item: DerlNewsItem, locale: AboutLocale): string | null {
  return item.date.length === 7 ? formatMonth(item.date, locale) : formatDate(item.date, locale);
}

/* ────────────────────────────────────────────────────────────────────────────
   The page
   ──────────────────────────────────────────────────────────────────────────── */

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = toAboutLocale(rawLocale);
  const otherLocale = locale === "km" ? "en" : "km";

  const [t, tl, tlOther, tTimings, tNav, cfg, stats] = await Promise.all([
    getTranslations("about"),
    getTranslations("about.landing"),
    getTranslations({ locale: otherLocale, namespace: "about.landing" }),
    getTranslations("about.timings"),
    getTranslations("nav"),
    getSiteConfig(),
    getCollectionStats(),
  ]);

  // ── Live status (first paint; the client keeps it current) ──
  const spec = cfg.hours.openingHoursSpec;
  const closures = cfg.hours.closures;
  const status = resolveLibraryStatus(new Date(), spec, closures);

  // ── Figures: every number is read from data, none is written here ──
  const pressTitles = JOURNEY_ACHIEVEMENTS.find((a) => a.id === "press-titles");
  const pressCount = formatSourcedNumber(pressTitles?.count, locale);
  const pressValue = pressCount && pressTitles?.isMinimum ? `${pressCount}+` : pressCount;
  const bulletinValue = formatSourcedNumber(PRESS_BULLETIN_TITLES, locale);

  // ── Visit ──
  const address = locale === "km" ? cfg.address.km : cfg.address.en;
  const mapUrl = cfg.links.mapPlace?.trim() || null;
  const facebookUrl = cfg.links.facebook?.trim() || null;
  const weekly = groupWeeklySpec(spec);
  const dayRange = (days: number[]) =>
    days.length === 1
      ? dayName(locale, days[0])
      : `${dayName(locale, days[0])} – ${dayName(locale, days[days.length - 1])}`;
  const hourFacts = [
    ...weekly.open.map((group) => ({
      key: `open-${group.days.join("")}`,
      label: dayRange(group.days),
      value: group.intervals
        .flatMap((r) => {
          const from = formatClock(minutesToHHMM(r.open), locale);
          const to = formatClock(minutesToHHMM(r.close), locale);
          return from && to ? [`${from} – ${to}`] : [];
        })
        .join(" · "),
    })),
    ...weekly.closedDays.map((day) => ({
      key: `closed-${day}`,
      label: dayName(locale, day),
      value: tTimings("weekly.closed"),
    })),
  ];

  const mission = localized(LIBRARY_MISSION, locale);
  const vision = localized(LIBRARY_VISION, locale);
  const visionOther = secondaryText(LIBRARY_VISION, locale);
  const motto = localized(LIBRARY_MOTTO, locale);
  const pressText = localized(PRESS_DESCRIPTION, locale);
  const [heroWide, heroLeft, heroRight] = ABOUT_HERO_PHOTOS;
  const [pressTall, pressTop, pressBottom] = PRESS_PHOTOS;

  return (
    <div className="about-page bg-bg-body">
      {/* The page's one JSON-LD document: the site graph (SEO Phase 4). */}
      <PageJsonLd />

      {/* ── Hero ──────────────────────────────────────────────────────── */}
      <section aria-labelledby="about-title">
        <div
          className={`${WRAP} grid gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-16 lg:py-20`}
        >
          <div className="min-w-0">
            <Eyebrow>{t("eyebrow")}</Eyebrow>
            <p
              lang={otherLocale}
              className="about-wrap mt-4 text-[16px] text-text-body [&:lang(en)]:font-record [&:lang(km)]:font-kh [&:lang(km)]:leading-[1.7] lg:text-[18px]"
            >
              {tlOther("libraryName")}
            </p>
            <h1
              id="about-title"
              lang={locale}
              className="about-title about-wrap mt-2 font-record text-[38px] font-bold leading-[1.15] tracking-[-0.01em] text-brand lg:text-[56px] lg:leading-[1.1] [&:lang(km)]:text-[32px] lg:[&:lang(km)]:text-[46px]"
            >
              {tl.rich("titleRich", { accent })}
            </h1>
            <p className="about-copy about-measure mt-4 text-[16px] text-text-body lg:mt-5 lg:text-[18px]">
              {tl("intro")}
            </p>
            <ActionRow className="mt-6 lg:mt-7">
              <AboutLinkAction href="/books" variant="primary">
                {t("actions.browseELibrary")}
              </AboutLinkAction>
              <AboutLinkAction href="/about/timings#visit" icon={MapPin}>
                {tl("planVisit")}
              </AboutLinkAction>
            </ActionRow>
            <div className="mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-divider pt-4">
              <LibraryOpenStatus
                initialStatus={status}
                spec={spec}
                closures={closures}
                locale={locale}
                showTimezone={false}
              />
              <a href="#visit" className="rounded text-[15px] font-medium text-brand hover:underline">
                {tl("campus")}
              </a>
            </div>
          </div>

          <figure className="min-w-0">
            <div role="group" aria-label={tl("photosLabel")} className="grid grid-cols-2 gap-3">
              <Photo
                photo={heroWide}
                locale={locale}
                preload
                className="col-span-2 aspect-[16/9]"
                sizes="(min-width: 1200px) 590px, (min-width: 1024px) 50vw, 100vw"
              />
              <Photo
                photo={heroLeft}
                locale={locale}
                className="aspect-[4/3]"
                sizes="(min-width: 1200px) 290px, (min-width: 1024px) 25vw, 50vw"
              />
              <Photo
                photo={heroRight}
                locale={locale}
                className="aspect-[4/3]"
                sizes="(min-width: 1200px) 290px, (min-width: 1024px) 25vw, 50vw"
              />
            </div>
            <figcaption className="about-copy mt-3 text-[13px] text-text-muted">
              {tl("heroCaption")}
            </figcaption>
          </figure>
        </div>
      </section>

      {/* ── Figures ───────────────────────────────────────────────────── */}
      <section aria-labelledby="figures-heading" className="border-t border-divider">
        <div className={`${WRAP} py-10 lg:py-12`}>
          <h2 id="figures-heading" className="sr-only">
            {tl("figures.heading")}
          </h2>
          <StatRow
            items={[
              {
                key: "titles",
                value: formatSourcedNumber(PHYSICAL_COLLECTION.titles, locale),
                label: tl("figures.titles"),
              },
              {
                key: "copies",
                value: formatSourcedNumber(PHYSICAL_COLLECTION.copies.total, locale),
                label: tl("figures.copies"),
              },
              {
                key: "digital",
                value: stats ? formatNumber(stats.totalDigitalResources, locale) : null,
                label: tl("figures.digital"),
              },
              { key: "press", value: pressValue, label: tl("figures.press") },
            ]}
          />
        </div>
      </section>

      {/* ── Vision and mission ────────────────────────────────────────── */}
      <Band id="purpose">
        <h2 id="purpose-heading" className="sr-only">
          {tl("purpose.heading")}
        </h2>
        <div className="grid gap-10 md:grid-cols-2 lg:gap-16">
          {vision && (
            <div className="min-w-0">
              <Eyebrow as="h3">{tl("purpose.vision")}</Eyebrow>
              <p
                lang={vision.lang}
                className="about-title about-wrap mt-4 font-record text-[24px] font-semibold leading-[1.35] text-brand lg:text-[30px]"
              >
                <EmphasisedText text={vision.text} emphasis={LIBRARY_VISION.emphasis?.[vision.lang]} />
              </p>
              {visionOther && (
                <p
                  lang={visionOther.lang}
                  className="about-copy mt-4 text-[15px] text-text-muted [&:lang(km)]:font-kh"
                >
                  «{visionOther.text}»
                </p>
              )}
            </div>
          )}
          {mission && (
            <div className="min-w-0">
              <Eyebrow as="h3">{tl("purpose.mission")}</Eyebrow>
              <p
                lang={mission.lang}
                className="about-copy mt-4 text-[16px] text-text-body [&:lang(km)]:font-kh lg:text-[17px]"
              >
                {mission.text}
              </p>
              {motto && (
                <p
                  lang={motto.lang}
                  className="about-copy mt-4 border-l-2 border-accent pl-4 font-kh text-[15px] font-semibold text-brand"
                >
                  «{motto.text}»
                </p>
              )}
            </div>
          )}
        </div>
      </Band>

      {/* ── Core values ───────────────────────────────────────────────── */}
      <Band id="values">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-16">
          <BandHeading
            id="values"
            eyebrow={tl("values.eyebrow")}
            title={tl("values.heading")}
            intro={tl("values.intro")}
          />
          <ol className="grid border-t border-divider sm:grid-cols-2 sm:gap-x-10">
            {CORE_VALUES.map((value, index) => {
              const lead = localized(value, locale);
              const other = secondaryText(value, locale);
              if (!lead) return null;
              return (
                <li
                  key={value.en}
                  className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 border-b border-divider/60 py-4"
                >
                  <span aria-hidden="true" className={`font-record text-[18px] font-semibold tabular-nums ${GOLD}`}>
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0">
                    <span
                      lang={lead.lang}
                      className="about-title about-wrap block font-record text-[20px] font-semibold leading-[1.3] text-brand"
                    >
                      {lead.text}
                    </span>
                    {other && (
                      <span
                        lang={other.lang}
                        className="about-wrap mt-0.5 block text-[14px] text-text-muted [&:lang(km)]:font-kh"
                      >
                        {other.text}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </Band>

      {/* ── Services ──────────────────────────────────────────────────── */}
      <Band id="services">
        <div className="grid gap-4 lg:grid-cols-2 lg:items-end lg:gap-16">
          <BandHeading id="services" eyebrow={tl("services.eyebrow")} title={tl("services.heading")} />
          <p className="about-copy text-[15px] text-text-muted lg:text-[16px]">{tl("services.intro")}</p>
        </div>
        <ul className="mt-8 grid gap-x-10 sm:grid-cols-2 lg:mt-10 lg:grid-cols-3">
          {LIBRARY_SERVICES.map((service) => {
            const title = localized(service.title, locale);
            const description = localized(service.description, locale);
            if (!title) return null;
            return (
              <li key={service.id} className="flex flex-col border-t border-divider py-5">
                <h3
                  lang={title.lang}
                  className="about-title about-wrap text-[17px] font-semibold leading-[1.45] text-brand"
                >
                  {title.text}
                </h3>
                {description && (
                  <p lang={description.lang} className="about-copy mt-1.5 text-[15px] text-text-muted">
                    {description.text}
                  </p>
                )}
                {service.link && (
                  <AboutArrowLink href={service.link.href} className="mt-1 self-start">
                    {tl(`services.links.${service.link.labelKey}`)}
                  </AboutArrowLink>
                )}
              </li>
            );
          })}
        </ul>
      </Band>

      {/* ── PTEC Library Press ────────────────────────────────────────── */}
      <section
        id="press"
        aria-labelledby="press-heading"
        className="relative isolate overflow-hidden bg-plate text-white"
      >
        <Image
          src={PRESS_BACKGROUND_PHOTO.src}
          alt=""
          fill
          sizes="100vw"
          className="-z-20 object-cover"
        />
        {/* Darkest behind the text so white copy keeps ≥ 4.5:1 over any part
            of the photograph; lighter behind the photo group. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-plate/[0.96] lg:bg-transparent lg:bg-linear-to-r lg:from-plate/[0.96] lg:from-45% lg:to-plate/[0.82]"
        />
        <div className={`${WRAP} grid gap-10 py-14 lg:grid-cols-2 lg:items-center lg:gap-16 lg:py-20`}>
          <div className="min-w-0">
            <BandHeading id="press" tone="onDark" eyebrow={tl("press.eyebrow")} title={tl("press.heading")} />
            {pressText && (
              <p lang={pressText.lang} className="about-copy about-measure mt-3 text-[15px] text-white/85 lg:text-[16px]">
                {pressText.text}
              </p>
            )}
            <StatRow
              tone="onDark"
              className="mt-8 max-w-md lg:grid-cols-2"
              items={[
                { key: "instructor", value: pressValue, label: tl("press.instructorTitles") },
                {
                  key: "bulletin",
                  value: bulletinValue,
                  label: tl("press.bulletinTitles"),
                  hint: bulletinValue ? null : tl("press.bulletinPending"),
                },
              ]}
            />
            <div className="mt-8" data-about-print="hide">
              <AboutLinkAction href="/about/our-journey#achievements" variant="onDark" trailingIcon={ArrowRight}>
                {tl("press.more")}
              </AboutLinkAction>
            </div>
          </div>
          <div
            role="group"
            aria-label={tl("press.photosLabel")}
            className="grid min-w-0 grid-cols-2 gap-3"
          >
            <Photo
              photo={pressTall}
              locale={locale}
              className="row-span-2 aspect-[3/4] h-full"
              sizes="(min-width: 1200px) 290px, (min-width: 1024px) 25vw, 50vw"
            />
            <Photo
              photo={pressTop}
              locale={locale}
              className="aspect-[4/3]"
              sizes="(min-width: 1200px) 290px, (min-width: 1024px) 25vw, 50vw"
            />
            <Photo
              photo={pressBottom}
              locale={locale}
              className="aspect-[4/3]"
              sizes="(min-width: 1200px) 290px, (min-width: 1024px) 25vw, 50vw"
            />
          </div>
        </div>
      </section>

      {/* ── Latest from DERL ──────────────────────────────────────────── */}
      <Band id="news" ruled={false}>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <BandHeading id="news" eyebrow={tl("news.eyebrow")} title={tl("news.heading")} />
          <AboutExternalAction
            href={facebookUrl}
            variant="link"
            newTab
            newTabLabel={t("meta.newTab")}
            trailingIcon={ArrowRight}
          >
            {tl("news.follow")}
          </AboutExternalAction>
        </div>
        <ul className="mt-8 grid gap-10 md:grid-cols-3 md:gap-8 lg:mt-10">
          {DERL_NEWS.map((item) => {
            const title = localized(item.title, locale);
            const otherTitle = secondaryText(item.title, locale);
            const summary = localized(item.summary, locale);
            const category = localized(item.category, locale);
            const date = newsDate(item, locale);
            if (!title) return null;
            return (
              <li key={item.id} className="min-w-0">
                <article>
                  <Photo
                    photo={item.photo}
                    locale={locale}
                    className="aspect-[4/3]"
                    sizes="(min-width: 1200px) 370px, (min-width: 768px) 33vw, 100vw"
                  />
                  <p className={`about-wrap mt-4 text-[13px] font-semibold ${GOLD}`}>
                    {category && <span lang={category.lang}>{category.text}</span>}
                    {category && date && " · "}
                    {date && <time dateTime={item.date}>{date}</time>}
                  </p>
                  <h3
                    lang={title.lang}
                    className="about-title about-wrap mt-1.5 font-record text-[19px] font-semibold leading-[1.35] text-brand lg:text-[21px]"
                  >
                    {item.href ? (
                      <Link href={item.href} className="rounded hover:underline">
                        {title.text}
                      </Link>
                    ) : (
                      title.text
                    )}
                  </h3>
                  {summary && (
                    <p lang={summary.lang} className="about-copy mt-1.5 text-[15px] text-text-body">
                      {summary.text}
                    </p>
                  )}
                  {otherTitle && (
                    <p
                      lang={otherTitle.lang}
                      className="about-copy mt-2 text-[14px] text-text-muted [&:lang(en)]:font-record [&:lang(km)]:font-kh"
                    >
                      {otherTitle.text}
                    </p>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      </Band>

      {/* ── Explore ───────────────────────────────────────────────────── */}
      <Band id="explore">
        <BandHeading id="explore" eyebrow={tl("explore.eyebrow")} title={tl("explore.heading")} />
        <ul className="mt-8 grid gap-x-10 sm:grid-cols-2 lg:mt-10 lg:grid-cols-3">
          {ABOUT_NAV.map((item) => (
            <li key={item.key} className="border-t border-divider">
              <Link
                href={item.href}
                className="group flex min-h-11 items-start justify-between gap-4 rounded py-5"
              >
                <span className="min-w-0">
                  <span className="about-title about-wrap block font-record text-[20px] font-semibold leading-[1.3] text-brand group-hover:underline">
                    {tNav(item.labelKey)}
                  </span>
                  <span className="about-copy mt-1 block text-[14px] text-text-muted">
                    {t(item.descriptionKey)}
                  </span>
                </span>
                <ArrowRight aria-hidden="true" className={`mt-1.5 size-4 shrink-0 ${GOLD}`} />
              </Link>
            </li>
          ))}
        </ul>
      </Band>

      {/* ── Visit us ──────────────────────────────────────────────────── */}
      <Band id="visit">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="min-w-0">
            <BandHeading
              id="visit"
              eyebrow={tl("visit.eyebrow")}
              title={tl("visit.heading")}
              intro={tl("visit.intro")}
            />
            <ActionRow className="mt-6">
              <AboutExternalAction
                href={mapUrl}
                icon={MapPin}
                variant="primary"
                newTab
                newTabLabel={t("meta.newTab")}
              >
                {t("actions.getDirections")}
              </AboutExternalAction>
              <AboutExternalAction href={cfg.phoneLibraryTel} icon={Phone}>
                {t("actions.callLibrary")}
              </AboutExternalAction>
            </ActionRow>
          </div>
          <FactList
            facts={[
              ...(address ? [{ key: "address", label: tTimings("visit.addressLabel"), value: address }] : []),
              ...(cfg.phoneLibrary
                ? [
                    {
                      key: "phone",
                      label: tTimings("visit.phoneLabel"),
                      value: (
                        <a href={cfg.phoneLibraryTel} className="rounded font-medium text-brand hover:underline">
                          {cfg.phoneLibrary}
                        </a>
                      ),
                    },
                  ]
                : []),
              ...hourFacts,
            ]}
          />
        </div>
      </Band>
    </div>
  );
}
