import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BookOpen, Library, MapPin } from "lucide-react";
import { localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import { getOrgIdentity, getSiteConfig } from "@/lib/system-settings/config";
import { getCollectionStats } from "@/lib/collection-stats";
import { toAboutLocale, formatDate, formatNumber, formatSourcedNumber, localized } from "@/lib/about/format";
import {
  ABOUT_CONTENT_REVIEWED_AT,
  COLLECTION_LANGUAGES,
  DDC_CATEGORIES,
  PHYSICAL_COLLECTION,
  SPECIAL_COLLECTIONS,
} from "@/lib/about/content";
import AboutPageShell from "@/components/about/AboutPageShell";
import DdcTable from "@/components/about/DdcTable";
import {
  AboutArrowLink,
  AboutExternalAction,
  AboutLinkAction,
} from "@/components/about/actions";
import {
  AboutSection,
  ContentLastUpdated,
  EmptyContentState,
  Note,
  StatRow,
  SubHeading,
  accent,
} from "@/components/about/primitives";
import { siteNameFor } from "@/lib/seo/brand";

// The digital figures come from getCollectionStats(), itself cached for five
// minutes under the "collection-stats" tag — every content mutation
// invalidates that tag, so this page follows the catalogue without a shorter
// window here.
export const revalidate = 600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about.collection" });
  const org = await getOrgIdentity();
  const alternates = localeAlternates("/about/collection", locale);
  // The document <title> gets the brand from the site's titleTemplate
  // ("%s · PTEC Library"), so `title` must NOT repeat it. An Open Graph title
  // travels alone into a social card, so that one is branded explicitly.
  const title = t("metaTitle");
  const description = t("metaDescription");
  const socialTitle = `${title} · ${siteNameFor(org, locale)}`;

  // One builder, so this block cannot drift from its four identical siblings
  // again: all five hand-wrote siteName + locale and none of them carried
  // og:locale:alternate or an og:image:alt, verified absent on production
  // 2026-09-20.
  const openGraph = buildOpenGraph({
    locale,
    org,
    title: socialTitle,
    description,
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
      description,
      images: openGraph.images,
    }),
  };
}

/** One holdings column: a label/figure list whose last row is the total. */
function HoldingsList({ rows }: { rows: { key: string; label: string; value: string | null }[] }) {
  return (
    <dl className="mt-4 border-t border-divider">
      {rows.map((row, index) => {
        const isTotal = index === rows.length - 1;
        return (
          <div
            key={row.key}
            className={`flex items-baseline justify-between gap-4 py-2.5 ${
              isTotal ? "font-semibold" : "border-b border-divider/60"
            }`}
          >
            <dt className="about-wrap text-[15px] text-text-body">{row.label}</dt>
            <dd className="shrink-0 text-[15px] tabular-nums text-text-heading">{row.value ?? "—"}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export default async function LibraryCollectionPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = toAboutLocale(rawLocale);
  const otherLocale = locale === "km" ? "en" : "km";

  const [t, tc, tcOther, cfg, digital] = await Promise.all([
    getTranslations("about"),
    getTranslations("about.collection"),
    getTranslations({ locale: otherLocale, namespace: "about.collection" }),
    getSiteConfig(),
    getCollectionStats(),
  ]);

  const asOfDate = formatDate(PHYSICAL_COLLECTION.asOf, locale);
  const reviewedDate = formatDate(ABOUT_CONTENT_REVIEWED_AT, locale);
  const mapUrl = cfg.links.mapPlace?.trim() || null;
  const conflictCode = DDC_CATEGORIES.find((c) => c.hasCodeConflict)?.code ?? null;
  const languages = COLLECTION_LANGUAGES.flatMap((language) => {
    const name = localized(language.name, locale);
    return name ? [{ ...language, name }] : [];
  });

  return (
    <AboutPageShell
      page="collection"
      locale={locale}
      hero={{
        category: tc("category"),
        title: tc.rich("titleRich", { accent }),
        secondaryTitle: tcOther("title"),
        secondaryLang: otherLocale,
        intro: tc("intro"),
        action: (
          <>
            <AboutLinkAction href="/catalogs" icon={Library} variant="primary">
              {t("actions.browseCatalogue")}
            </AboutLinkAction>
            <AboutLinkAction href="/books" icon={BookOpen}>
              {t("actions.browseELibrary")}
            </AboutLinkAction>
          </>
        ),
      }}
      sections={[
        { id: "numbers", label: tc("stats.short") },
        { id: "holdings", label: tc("holdings.short") },
        { id: "subjects", label: tc("ddc.short") },
        { id: "languages", label: tc("languages.heading") },
        { id: "special", label: tc("special.heading") },
      ]}
    >
      {/* ── In numbers ───────────────────────────────────────────────────
          Every figure comes from ONE typed source (lib/about/content) and is
          formatted once. `formatSourcedNumber` returns null for a figure the
          source states inconsistently, so a contested number renders "—". */}
      <AboutSection id="numbers" title={tc("stats.heading")}>
        <StatRow
          items={[
            {
              key: "titles",
              value: formatSourcedNumber(PHYSICAL_COLLECTION.titles, locale),
              label: tc("stats.titles"),
              hint: tc("stats.titlesHint"),
            },
            {
              key: "copies",
              value: formatSourcedNumber(PHYSICAL_COLLECTION.copies.total, locale),
              label: tc("stats.copies"),
              hint: tc("stats.copiesHint"),
            },
            {
              key: "languages",
              value: formatNumber(COLLECTION_LANGUAGES.length, locale),
              label: tc("stats.languages"),
              hint: tc("stats.languagesHint"),
            },
            {
              key: "special",
              value: formatNumber(SPECIAL_COLLECTIONS.length, locale),
              label: tc("stats.specialCollections"),
              hint: tc("stats.specialCollectionsHint"),
            },
          ]}
        />
        {/* The one caveat about these numbers, stated where the numbers are. */}
        <Note className="mt-6">
          {tc("stats.measurementNote")}
          {asOfDate && ` ${tc("stats.asOf", { date: asOfDate })}.`}
        </Note>
      </AboutSection>

      {/* ── Physical and digital ─────────────────────────────────────────
          The digital column counts LIVE from the e-Library catalogue (the
          source form's §6.4 was blank, and a live exact count beats a stale
          supplied one). A failed count says so instead of rendering zeros. */}
      <AboutSection id="holdings" title={tc("holdings.heading")}>
        <div className="grid gap-10 sm:grid-cols-2 sm:gap-12">
          <div>
            <SubHeading>{tc("physical.heading")}</SubHeading>
            <p className="about-copy mt-1.5 text-[15px] text-text-body">{tc("physical.body")}</p>
            <HoldingsList
              rows={[
                {
                  key: "general",
                  label: tc("physical.nonTextbook"),
                  value: formatSourcedNumber(PHYSICAL_COLLECTION.copies.nonTextbook, locale),
                },
                {
                  key: "textbook",
                  label: tc("physical.textbook"),
                  value: formatSourcedNumber(PHYSICAL_COLLECTION.copies.textbook, locale),
                },
                {
                  key: "total",
                  label: tc("physical.totalCopies"),
                  value: formatSourcedNumber(PHYSICAL_COLLECTION.copies.total, locale),
                },
              ]}
            />
            <div className="mt-3 flex flex-wrap gap-x-6" data-about-print="hide">
              <AboutArrowLink href="/catalogs">{t("actions.browseCatalogue")}</AboutArrowLink>
              <AboutExternalAction href={mapUrl} icon={MapPin} variant="link" newTab newTabLabel={t("meta.newTab")}>
                {t("actions.getDirections")}
              </AboutExternalAction>
            </div>
          </div>

          <div>
            <SubHeading>{tc("digital.heading")}</SubHeading>
            <p className="about-copy mt-1.5 text-[15px] text-text-body">{tc("digital.body")}</p>
            {digital ? (
              <>
                <HoldingsList
                  rows={[
                    { key: "books", label: tc("digital.books"), value: formatNumber(digital.books, locale) },
                    { key: "theses", label: tc("digital.theses"), value: formatNumber(digital.theses, locale) },
                    {
                      key: "publications",
                      label: tc("digital.publications"),
                      value: formatNumber(digital.publications, locale),
                    },
                    {
                      key: "total",
                      label: tc("digital.total"),
                      value: formatNumber(digital.totalDigitalResources, locale),
                    },
                  ]}
                />
                <Note className="mt-2">{tc("digital.liveNote")}</Note>
              </>
            ) : (
              <EmptyContentState title={tc("digital.unavailable")} className="mt-4" />
            )}
            <div className="mt-3 flex flex-wrap gap-x-6" data-about-print="hide">
              <AboutArrowLink href="/books">{t("actions.browseELibrary")}</AboutArrowLink>
            </div>
          </div>
        </div>
      </AboutSection>

      {/* ── By subject ───────────────────────────────────────────────── */}
      <AboutSection id="subjects" title={tc("ddc.heading")} description={tc("classification.body")}>
        <DdcTable
          categories={DDC_CATEGORIES}
          locale={locale}
          labels={{
            caption: tc("ddc.tableCaption"),
            code: tc("ddc.colCode"),
            category: tc("ddc.colCategory"),
            titles: tc("ddc.colTitles"),
            share: tc("ddc.colShare"),
            total: tc("ddc.total"),
            localGrouping: tc("ddc.localGrouping"),
            conflictNote: conflictCode ? tc("ddc.conflictFootnote", { code: conflictCode }) : null,
          }}
        />
      </AboutSection>

      {/* ── Languages ────────────────────────────────────────────────────
          Plain text, not chips: the public catalogue has no language facet,
          and something that looks pressable but does nothing is worse than
          a sentence. A language that gains a filter becomes a link. */}
      <AboutSection id="languages" title={tc("languages.heading")} description={tc("languages.intro")}>
        <ul className="flex flex-wrap items-center gap-y-1 text-[17px] text-text-heading">
          {languages.map((language, index) => (
            <li key={language.id} className="flex items-center">
              {index > 0 && (
                <span aria-hidden="true" className="px-2.5 text-text-muted">
                  ·
                </span>
              )}
              {language.catalogFilter ? (
                <AboutArrowLink href={language.catalogFilter}>{language.name.text}</AboutArrowLink>
              ) : (
                <span lang={language.name.lang}>{language.name.text}</span>
              )}
            </li>
          ))}
        </ul>
        <Note>{tc("languages.noFilterNote")}</Note>
      </AboutSection>

      {/* ── Special collections ──────────────────────────────────────── */}
      <AboutSection id="special" title={tc("special.heading")} description={tc("special.intro")}>
        <ul className="border-t border-divider">
          {SPECIAL_COLLECTIONS.map((collection) => {
            const title = localized(collection.title, locale);
            const description = localized(collection.description, locale);
            return (
              <li
                key={collection.id}
                className="flex flex-col gap-2 border-b border-divider/60 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-8"
              >
                <div className="min-w-0">
                  {title && <SubHeading lang={title.lang}>{title.text}</SubHeading>}
                  {description && (
                    <p lang={description.lang} className="about-copy mt-1 text-[15px] text-text-muted">
                      {description.text}
                    </p>
                  )}
                </div>
                <div className="shrink-0" data-about-print="hide">
                  {collection.href ? (
                    <AboutArrowLink href={collection.href}>{tc("special.browse")}</AboutArrowLink>
                  ) : (
                    // No route exists for this collection, so no button —
                    // just a statement of where to find it.
                    <p className="text-[14px] text-text-muted sm:pt-0.5">{tc("special.notOnline")}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <ContentLastUpdated
          reviewedLabel={reviewedDate ? t("meta.reviewed", { date: reviewedDate }) : null}
          note={t("meta.sourceNote")}
          className="mt-8"
        />
      </AboutSection>
    </AboutPageShell>
  );
}
